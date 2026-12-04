// VOXACT device-agent API
// Authenticated polling endpoint for the Windows Python agent.
// Supports ONLY VOLUME_UP / VOLUME_DOWN. Never accepts shell commands.
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Device-Id, X-Device-Key",
};

// Demo device credentials — replace before deploying to production.
// Keep these in sync with python-agent/agent.py.
const DEVICE_CREDENTIALS: Record<string, string> = {
  "voxact-laptop-01": "voxact-demo-secret-01",
};

const ALLOWED_COMMANDS = new Set(["VOLUME_UP", "VOLUME_DOWN"]);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function loadCredentials(): Record<string, string> {
  const extraRaw = Deno.env.get("DEVICE_CREDENTIALS_JSON");
  if (!extraRaw) return DEVICE_CREDENTIALS;
  try {
    const parsed = JSON.parse(extraRaw) as Record<string, unknown>;
    const merged: Record<string, string> = { ...DEVICE_CREDENTIALS };
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v.length > 0) merged[k] = v;
    }
    return merged;
  } catch {
    return DEVICE_CREDENTIALS;
  }
}

function authenticateDevice(req: Request): string | null {
  const deviceId = req.headers.get("X-Device-Id")?.trim();
  const deviceKey = req.headers.get("X-Device-Key");
  if (!deviceId || !deviceKey) return null;
  const credentials = loadCredentials();
  if (credentials[deviceId] !== deviceKey) return null;
  return deviceId;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const deviceId = authenticateDevice(req);
    if (!deviceId) {
      return json({ error: "Invalid or missing device credentials" }, 401);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Expire stale pending commands for this device.
    const now = new Date().toISOString();
    await supabase
      .from("device_commands")
      .update({ status: "expired", result_note: "Command expired before pickup" })
      .eq("device_id", deviceId)
      .eq("status", "pending")
      .lt("expires_at", now);

    if (req.method === "GET") {
      // Agent polls: fetch the oldest pending volume command for this device.
      const { data, error } = await supabase
        .from("device_commands")
        .select("id, command_type, status, created_at, expires_at")
        .eq("device_id", deviceId)
        .eq("status", "pending")
        .in("command_type", ["VOLUME_UP", "VOLUME_DOWN"])
        .gte("expires_at", now)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (error) return json({ error: error.message }, 500);

      if (!data) return json({ command: null });
      if (!ALLOWED_COMMANDS.has(data.command_type)) {
        return json({ command: null });
      }

      // Atomically claim it (pending -> delivered) so two polls cannot both run it.
      const { data: claimed, error: claimError } = await supabase
        .from("device_commands")
        .update({ status: "delivered" })
        .eq("id", data.id)
        .eq("status", "pending")
        .select("id, command_type, created_at")
        .maybeSingle();

      if (claimError) return json({ error: claimError.message }, 500);
      return json({ command: claimed ?? null });
    }

    if (req.method === "POST") {
      // Agent acknowledges a completed or failed command.
      const body = await req.json().catch(() => null);
      if (!body || typeof body.command_id !== "string" || typeof body.status !== "string") {
        return json({ error: "command_id and status are required" }, 400);
      }
      if (!["completed", "failed"].includes(body.status)) {
        return json({ error: "status must be 'completed' or 'failed'" }, 400);
      }

      const note = typeof body.result_note === "string" ? body.result_note.slice(0, 300) : "";
      const { data, error } = await supabase
        .from("device_commands")
        .update({ status: body.status, result_note: note, acknowledged_at: new Date().toISOString() })
        .eq("id", body.command_id)
        .eq("device_id", deviceId)
        .in("status", ["pending", "delivered"])
        .select("id, command_type, status, result_note, acknowledged_at")
        .maybeSingle();

      if (error) return json({ error: error.message }, 500);
      if (!data) return json({ error: "Command not found, already acknowledged, or expired" }, 404);

      await supabase.from("activity_log").insert({
        actor: deviceId,
        action: `Volume command ${data.status}`,
        detail: note ? `${data.command_type} — ${note}` : data.command_type,
      });

      return json({ ok: true, command: data });
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
