import { isSupabaseConfigured, supabase } from './supabase';
import type { AccessibilityAction, ParentalRemoteAction } from './commands';
import {
  applyMobileWebAction,
  getMobileWebState,
  isMobileDevice,
  type MobileActionCallbacks,
} from './mobileWebFallback';

const BRIDGE_CHANNEL = 'voxact-remote-bridge';
const LOCAL_AGENT_URL = 'http://127.0.0.1:8765';

export interface PairVerifyPayload {
  requestId: string;
  code: string;
  parentName: string;
}

export interface PairVerifiedPayload {
  requestId: string;
  code: string;
  valid: boolean;
  childId: string;
  childName: string;
}

export interface ParentRemotePayload {
  securityCode: string;
  action: ParentalRemoteAction;
  folderName?: string;
  parentName: string;
  sentAt: string;
}

export interface AdminWebActionPayload {
  action:
    | 'NEXT_TAB'
    | 'PREV_TAB'
    | 'CLOSE_TAB'
    | 'REMINDER_PING'
    | 'BRIGHTNESS_UP'
    | 'BRIGHTNESS_DOWN'
    | 'VOLUME_UP'
    | 'VOLUME_DOWN'
    | 'CREATE_FOLDER';
  folderName?: string;
  adminName: string;
  detail?: string;
  sentAt: string;
}

export function getOrCreateChildSecurityCode(childId: string): string {
  const storageKey = `voxact_child_security_code_${childId}`;
  try {
    const existing = window.sessionStorage.getItem(storageKey);
    if (existing && /^\d{6}$/.test(existing)) return existing;
    const digits = new Uint32Array(1);
    window.crypto.getRandomValues(digits);
    const code = String(100000 + (digits[0] % 900000));
    window.sessionStorage.setItem(storageKey, code);
    return code;
  } catch {
    return '482910';
  }
}

export function regenerateChildSecurityCode(childId: string): string {
  const storageKey = `voxact_child_security_code_${childId}`;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // ignore
  }
  return getOrCreateChildSecurityCode(childId);
}

export function playAlertChime(kind: 'emergency' | 'task' | 'action' = 'task'): void {
  if (typeof window === 'undefined') return;
  const volScale = Math.max(0, Math.min(1, getMobileWebState().volume / 100));
  if (volScale <= 0) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes =
      kind === 'emergency'
        ? [880, 660, 880, 660]
        : kind === 'action'
          ? [523.25, 659.25]
          : [587.33, 783.99, 987.77];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'emergency' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.12);
      gain.gain.setValueAtTime(0.08 * volScale, ctx.currentTime + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.12 + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.12);
      osc.stop(ctx.currentTime + idx * 0.12 + 0.12);
    });
  } catch {
    // Ignore autoplay restriction errors.
  }
}

export async function verifyChildSecurityCode(
  code: string,
  parentName: string,
): Promise<{ valid: boolean; childName?: string; reason?: string }> {
  const trimmed = code.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    return { valid: false, reason: 'Enter the 6-digit security code shown on the Child dashboard.' };
  }
  if (!isSupabaseConfigured) {
    return { valid: false, reason: 'Supabase Realtime is not configured.' };
  }

  return new Promise((resolve) => {
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let settled = false;
    const channel = supabase.channel(`${BRIDGE_CHANNEL}-verify-${requestId}`, {
      config: { broadcast: { self: false } },
    });

    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      supabase.removeChannel(channel);
      resolve({
        valid: false,
        reason: 'No Child device responded. Make sure the Child dashboard is open on the other laptop and check the 6-digit code.',
      });
    }, 3500);

    channel
      .on('broadcast', { event: 'pair_verified' }, ({ payload }) => {
        const res = payload as PairVerifiedPayload;
        if (settled || res.requestId !== requestId) return;
        settled = true;
        window.clearTimeout(timeout);
        supabase.removeChannel(channel);
        if (res.valid) {
          resolve({ valid: true, childName: res.childName });
        } else {
          resolve({ valid: false, reason: 'Security code did not match the active Child session.' });
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          const bridge = supabase.channel(BRIDGE_CHANNEL);
          await bridge.subscribe();
          await bridge.send({
            type: 'broadcast',
            event: 'pair_verify',
            payload: { requestId, code: trimmed, parentName } satisfies PairVerifyPayload,
          });
          supabase.removeChannel(bridge);
        }
      });
  });
}

export async function sendParentRemoteCommand(payload: ParentRemotePayload): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase Realtime is not configured.');
  const channel = supabase.channel(BRIDGE_CHANNEL);
  await channel.subscribe();
  await channel.send({
    type: 'broadcast',
    event: 'parent_command',
    payload,
  });
  supabase.removeChannel(channel);
}

export async function sendAdminWebAction(payload: AdminWebActionPayload): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase Realtime is not configured.');
  const channel = supabase.channel(BRIDGE_CHANNEL);
  await channel.subscribe();
  await channel.send({
    type: 'broadcast',
    event: 'admin_web_action',
    payload,
  });
  supabase.removeChannel(channel);
}

export function subscribeRemoteBridge(handlers: {
  onPairVerify?: (payload: PairVerifyPayload) => Promise<PairVerifiedPayload | null> | PairVerifiedPayload | null;
  onParentCommand?: (payload: ParentRemotePayload) => void;
  onAdminWebAction?: (payload: AdminWebActionPayload) => void;
}) {
  if (!isSupabaseConfigured) return () => {};

  const channel = supabase
    .channel(BRIDGE_CHANNEL, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'pair_verify' }, async ({ payload }) => {
      if (!handlers.onPairVerify) return;
      const req = payload as PairVerifyPayload;
      const reply = await handlers.onPairVerify(req);
      if (reply) {
        const replyChan = supabase.channel(`${BRIDGE_CHANNEL}-verify-${req.requestId}`);
        await replyChan.subscribe();
        await replyChan.send({
          type: 'broadcast',
          event: 'pair_verified',
          payload: reply,
        });
        supabase.removeChannel(replyChan);
      }
    })
    .on('broadcast', { event: 'parent_command' }, ({ payload }) => {
      handlers.onParentCommand?.(payload as ParentRemotePayload);
    })
    .on('broadcast', { event: 'admin_web_action' }, ({ payload }) => {
      handlers.onAdminWebAction?.(payload as AdminWebActionPayload);
    })
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// Own-Laptop Windows Accessibility Local Agent
// Uses same-origin Vite proxy (/local-assistant) first, falling back to direct
// http://127.0.0.1:8765 for preview/production builds.
// ---------------------------------------------------------------------------

export interface LocalAgentStatus {
  online: boolean;
  volumePercent?: number;
  brightnessPercent?: number;
  sandboxRoot?: string;
}

export class LocalAgentOfflineError extends Error {
  constructor(message = 'Local accessibility assistant is not running on port 8765.') {
    super(message);
    this.name = 'LocalAgentOfflineError';
  }
}

async function fetchLocalAgent(path: string, init?: RequestInit): Promise<Response> {
  const candidates = [`/local-assistant${path}`, `${LOCAL_AGENT_URL}${path}`];
  let lastError: unknown = null;

  for (const url of candidates) {
    try {
      const res = await fetch(url, init);
      const contentType = res.headers.get('content-type') ?? '';
      // If Vite dev server isn't proxying (e.g. preview server returning index.html or 404 HTML), try next candidate.
      if (url.startsWith('/') && !contentType.includes('application/json')) {
        continue;
      }
      // Proxy returns 502/504 when 127.0.0.1:8765 is down.
      if (res.status === 502 || res.status === 504) {
        lastError = new LocalAgentOfflineError();
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof LocalAgentOfflineError
    ? lastError
    : new LocalAgentOfflineError(
        lastError instanceof Error ? lastError.message : 'Could not reach local assistant',
      );
}

export async function checkLocalAccessibilityAgent(): Promise<LocalAgentStatus> {
  try {
    const res = await fetchLocalAgent('/health', { method: 'GET' });
    if (!res.ok) return { online: false };
    const body = await res.json();
    return {
      online: Boolean(body?.ok),
      volumePercent: typeof body?.volume_percent === 'number' ? body.volume_percent : undefined,
      brightnessPercent: typeof body?.brightness_percent === 'number' ? body.brightness_percent : undefined,
      sandboxRoot: typeof body?.sandbox_root === 'string' ? body.sandbox_root : undefined,
    };
  } catch {
    return { online: false };
  }
}

export async function executeLocalAccessibilityAction(
  action: AccessibilityAction,
  folderName?: string,
): Promise<{ ok: boolean; message: string; volumePercent?: number; brightnessPercent?: number }> {
  const res = await fetchLocalAgent('/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, folder_name: folderName }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(body?.error ?? `Local agent error (${res.status})`);
  }
  return {
    ok: true,
    message: body?.message ?? 'Action completed',
    volumePercent: typeof body?.volume_percent === 'number' ? body.volume_percent : undefined,
    brightnessPercent: typeof body?.brightness_percent === 'number' ? body.brightness_percent : undefined,
  };
}

export async function executeLocalOrMobileAction(
  action: AccessibilityAction,
  folderName?: string,
  callbacks?: MobileActionCallbacks,
): Promise<{
  ok: boolean;
  message: string;
  volumePercent?: number;
  brightnessPercent?: number;
  mode: 'local-agent' | 'mobile-web';
}> {
  try {
    const res = await executeLocalAccessibilityAction(action, folderName);
    return { ...res, mode: 'local-agent' };
  } catch (err) {
    if (err instanceof LocalAgentOfflineError && isMobileDevice()) {
      const mobileRes = applyMobileWebAction(action, folderName, callbacks);
      return { ...mobileRes, mode: 'mobile-web' };
    }
    throw err;
  }
}
