import { isSupabaseConfigured, supabaseKey, supabaseUrl } from './supabase';
import { predictMultilingualIntent, type PredictedLanguage, type UnifiedIntent } from './multilingualNlu';
import { sanitizeFolderName } from './commands';
import type { Role } from './types';

export type AiEngineSource = 'gemini' | 'openai' | 'ollama' | 'local-nlu';

export interface JarvisPrediction {
  intent: UnifiedIntent;
  authorized: boolean;
  confidence: number;
  detectedLanguage: PredictedLanguage;
  engine: AiEngineSource;
  reasoning: string;
  reply: string;
  folderName?: string;
  taskTitle?: string;
}

export const AUTHORIZED_INTENTS_BY_ROLE: Record<Role, Set<UnifiedIntent>> = {
  admin: new Set<UnifiedIntent>([
    'assign_task',
    'send_reminder',
    'next_tab',
    'prev_tab',
    'close_tab',
    'brightness_up',
    'brightness_down',
    'volume_up',
    'volume_down',
    'create_folder',
    'help',
  ]),
  user: new Set<UnifiedIntent>([
    'help',
    'need_water',
    'machine_failure',
    'construction_hazard',
    'volume_up',
    'volume_down',
    'brightness_up',
    'brightness_down',
    'next_tab',
    'prev_tab',
    'close_tab',
    'create_folder',
  ]),
  parent: new Set<UnifiedIntent>([
    'close_game',
    'next_tab',
    'prev_tab',
    'close_tab',
    'brightness_up',
    'brightness_down',
    'volume_up',
    'volume_down',
    'create_folder',
  ]),
  child: new Set<UnifiedIntent>([
    'volume_up',
    'volume_down',
    'brightness_up',
    'brightness_down',
    'next_tab',
    'prev_tab',
    'close_tab',
    'create_folder',
  ]),
};

let cloudUnavailableUntil = 0;

function defaultReplyForIntent(intent: UnifiedIntent, lang: PredictedLanguage, folderName?: string, taskTitle?: string): string {
  if (intent === 'unknown') {
    if (lang === 'ta') return 'மன்னிக்கவும், அந்தக் கட்டளை புரியவில்லை அல்லது அனுமதிக்கப்படவில்லை.';
    if (lang === 'tanglish') return 'Sorry, indha command puriyala allathu permission illai.';
    return 'I could not match that to an authorized action.';
  }
  const map: Record<Exclude<UnifiedIntent, 'unknown'>, string> = {
    help: 'Emergency SOS alert dispatched immediately.',
    need_water: 'Patient water & assistance request sent to Admin.',
    machine_failure: 'Machine failure report logged and sent to Admin.',
    construction_hazard: 'Construction safety hazard reported to Admin.',
    volume_up: 'Increasing system volume.',
    volume_down: 'Decreasing system volume.',
    brightness_up: 'Increasing display brightness.',
    brightness_down: 'Decreasing display brightness.',
    next_tab: 'Switching to the next browser tab.',
    prev_tab: 'Switching to the previous browser tab.',
    close_tab: 'Closing the active browser tab.',
    close_game: 'Closing the active gaming session on the child device.',
    create_folder: `Creating folder "${folderName ?? 'VOXACT_New_Folder'}" safely.`,
    assign_task: `Assigning task "${taskTitle ?? 'New Task'}" with a live web reminder.`,
    send_reminder: 'Sending a live task reminder pop-up.',
  };
  return map[intent];
}

function validateAgainstRole(
  raw: {
    intent: UnifiedIntent;
    confidence: number;
    detectedLanguage: PredictedLanguage;
    engine: AiEngineSource;
    reasoning: string;
    reply?: string;
    folderName?: string;
    taskTitle?: string;
  },
  role: Role,
): JarvisPrediction {
  const folderName = raw.intent === 'create_folder' ? sanitizeFolderName(raw.folderName ?? '') : undefined;
  const taskTitle = raw.intent === 'assign_task' ? (raw.taskTitle?.trim() || 'Follow up on voice instruction') : undefined;

  if (raw.intent === 'unknown') {
    return {
      intent: 'unknown',
      authorized: false,
      confidence: raw.confidence,
      detectedLanguage: raw.detectedLanguage,
      engine: raw.engine,
      reasoning: raw.reasoning,
      reply: raw.reply || defaultReplyForIntent('unknown', raw.detectedLanguage),
    };
  }

  const allowed = AUTHORIZED_INTENTS_BY_ROLE[role].has(raw.intent);
  if (!allowed) {
    return {
      intent: raw.intent,
      authorized: false,
      confidence: raw.confidence,
      detectedLanguage: raw.detectedLanguage,
      engine: raw.engine,
      reasoning: `Blocked by Safety Gate: ${raw.intent} is not authorized for role "${role}".`,
      reply: `Action "${raw.intent.replace(/_/g, ' ')}" is not permitted for the ${role} role.`,
    };
  }

  return {
    intent: raw.intent,
    authorized: true,
    confidence: raw.confidence,
    detectedLanguage: raw.detectedLanguage,
    engine: raw.engine,
    reasoning: raw.reasoning,
    reply: raw.reply || defaultReplyForIntent(raw.intent, raw.detectedLanguage, folderName, taskTitle),
    folderName,
    taskTitle,
  };
}

export async function predictWithJarvisAI(text: string, role: Role): Promise<JarvisPrediction> {
  const cleaned = text.trim();
  if (!cleaned) {
    return {
      intent: 'unknown',
      authorized: false,
      confidence: 0,
      detectedLanguage: 'en',
      engine: 'local-nlu',
      reasoning: 'Empty utterance',
      reply: 'Please speak or type a command.',
    };
  }

  // 1. Try Cloud LLM via secure Supabase Edge Function (if configured and available)
  if (isSupabaseConfigured && Date.now() > cloudUnavailableUntil) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 4500);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (supabaseKey) {
        headers.apikey = supabaseKey;
        headers.Authorization = `Bearer ${supabaseKey}`;
      }
      const res = await fetch(`${supabaseUrl}/functions/v1/ai-predict`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: cleaned, role }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      if (res.ok) {
        const payload = await res.json();
        const r = payload?.result;
        if (r && typeof r.intent === 'string') {
          return validateAgainstRole(
            {
              intent: r.intent as UnifiedIntent,
              confidence: typeof r.confidence === 'number' ? r.confidence : 0.85,
              detectedLanguage: r.detected_language ?? 'en',
              engine: payload.provider === 'openai' ? 'openai' : 'gemini',
              reasoning: r.reasoning ?? 'Predicted by cloud AI model',
              reply: r.reply,
              folderName: r.folder_name,
              taskTitle: r.task_title,
            },
            role,
          );
        }
      } else if (res.status === 404 || res.status === 503) {
        cloudUnavailableUntil = Date.now() + 60_000;
      }
    } catch {
      cloudUnavailableUntil = Date.now() + 30_000;
    }
  }

  // 2. Built-in Multilingual Semantic NLU Fallback (English / Tamil / Tanglish)
  const local = predictMultilingualIntent(cleaned);
  return validateAgainstRole(
    {
      intent: local.intent,
      confidence: local.confidence,
      detectedLanguage: local.detectedLanguage,
      engine: 'local-nlu',
      reasoning:
        local.matchedConcepts.length > 0
          ? `Matched semantic concepts: ${local.matchedConcepts.join(' + ')}`
          : 'No authorized concept match found',
      folderName: local.folderName,
      taskTitle: local.taskTitle,
    },
    role,
  );
}
