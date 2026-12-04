// VOXACT ai-predict API
// Uses an LLM (GEMINI_API_KEY or OPENAI_API_KEY stored securely as a Supabase
// Edge Function secret) to predict structured user/admin intent across
// English, Tamil, and Tanglish. Strictly maps output to allowlisted intents
// only — never executes or returns arbitrary shell commands.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const ALLOWED_INTENTS = new Set([
  "help",
  "need_water",
  "machine_failure",
  "construction_hazard",
  "volume_up",
  "volume_down",
  "brightness_up",
  "brightness_down",
  "next_tab",
  "prev_tab",
  "close_tab",
  "close_game",
  "create_folder",
  "assign_task",
  "send_reminder",
  "unknown",
]);

const SYSTEM_PROMPT = `You are VOXACT Jarvis, a strict safety-validated Voice-to-Action intent predictor for English, Tamil (தமிழ்), and Tanglish (romanized Tamil).
Predict what the user wants to say and return ONLY valid JSON matching this schema:
{
  "intent": "<one of: help | need_water | machine_failure | construction_hazard | volume_up | volume_down | brightness_up | brightness_down | next_tab | prev_tab | close_tab | close_game | create_folder | assign_task | send_reminder | unknown>",
  "confidence": <number 0.0 to 1.0>,
  "detected_language": "<en | ta | tanglish>",
  "folder_name": "<optional sanitized alphanumeric/underscore folder name if intent is create_folder>",
  "task_title": "<optional concise task title if intent is assign_task>",
  "reasoning": "<short 1-sentence explanation>",
  "reply": "<helpful Jarvis-style response in the user's language>"
}

Rules:
- Interpret natural conversational English, Tamil, and Tanglish (e.g. "romba irutta iruku" -> brightness_up, "thanni kudu" / "தண்ணீர்" -> need_water, "pasanga game vilayadranga off pannu" -> close_game, "satham kammi" -> volume_down, "adutha tab" -> next_tab, "udavi" -> help, "machine odanjuduchu" -> machine_failure).
- NEVER invent arbitrary shell commands or intents outside the fixed list. If a request is unsafe or unrelated (like deleting system files or running shell code), return intent "unknown".`;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function sanitizeResult(raw: Record<string, unknown>) {
  const rawIntent = typeof raw.intent === "string" ? raw.intent.trim() : "unknown";
  const intent = ALLOWED_INTENTS.has(rawIntent) ? rawIntent : "unknown";
  const confidence = typeof raw.confidence === "number" ? Math.max(0, Math.min(1, raw.confidence)) : 0.8;
  const detectedLanguage =
    raw.detected_language === "ta" || raw.detected_language === "tanglish" ? raw.detected_language : "en";
  const folderName =
    typeof raw.folder_name === "string"
      ? raw.folder_name.replace(/[^a-zA-Z0-9 _-]/g, "").trim().replace(/\s+/g, "_").slice(0, 40)
      : undefined;
  const taskTitle = typeof raw.task_title === "string" ? raw.task_title.trim().slice(0, 120) : undefined;
  const reasoning = typeof raw.reasoning === "string" ? raw.reasoning.slice(0, 200) : "Predicted by AI model";
  const reply = typeof raw.reply === "string" ? raw.reply.slice(0, 240) : "";
  return { intent, confidence, detected_language: detectedLanguage, folder_name: folderName, task_title: taskTitle, reasoning, reply };
}

async function callGemini(apiKey: string, text: string, role: string) {
  const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: `Role: ${role}\nUtterance: ${text}` }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini error (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data = await res.json();
  const content = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
  return { provider: "gemini", result: sanitizeResult(JSON.parse(content)) };
}

async function callOpenAI(apiKey: string, text: string, role: string) {
  const model = Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Role: ${role}\nUtterance: ${text}` },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI error (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content ?? "{}";
  return { provider: "openai", result: sanitizeResult(JSON.parse(content)) };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const body = await req.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const role = typeof body?.role === "string" ? body.role.trim() : "user";

    if (!text) return json({ error: "text is required" }, 400);

    const geminiKey = Deno.env.get("GEMINI_API_KEY")?.trim();
    const openAiKey = Deno.env.get("OPENAI_API_KEY")?.trim();

    if (geminiKey) {
      const out = await callGemini(geminiKey, text, role);
      return json(out);
    }
    if (openAiKey) {
      const out = await callOpenAI(openAiKey, text, role);
      return json(out);
    }

    return json({ configured: false, error: "No cloud LLM secret (GEMINI_API_KEY or OPENAI_API_KEY) configured" }, 503);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "AI prediction failed" }, 500);
  }
});
