import type { CommandType, Role } from './types';
import { predictMultilingualIntent, type PredictedLanguage } from './multilingualNlu';

export interface ParsedCommand {
  intent:
    | 'help'
    | 'need_water'
    | 'machine_failure'
    | 'construction_hazard'
    | 'volume_up'
    | 'volume_down'
    | 'unknown';
  label: string;
  commandType?: CommandType;
  reply: string;
  confidence?: number;
  detectedLanguage?: PredictedLanguage;
}

export const approvedPhrases = [
  'Help me',
  'Need water',
  'Report machine failure',
  'Report construction hazard',
  'Volume up',
  'Volume down',
];

export function intentsForRole(role: Role): Exclude<ParsedCommand['intent'], 'unknown'>[] {
  switch (role) {
    case 'child':
    case 'parent':
      return ['volume_up', 'volume_down'];
    default:
      return ['help', 'need_water', 'machine_failure', 'construction_hazard', 'volume_up', 'volume_down'];
  }
}

export function phrasesForRole(role: Role): string[] {
  if (role === 'child' || role === 'parent') {
    return ['Volume up', 'Volume down'];
  }
  return approvedPhrases;
}

function localizeReply(
  lang: PredictedLanguage,
  en: string,
  tanglish: string,
  ta: string,
): string {
  if (lang === 'ta') return ta;
  if (lang === 'tanglish') return tanglish;
  return en;
}

export function parseCommand(text: string, role?: Role): ParsedCommand {
  const cleaned = text.trim();
  const prediction = predictMultilingualIntent(cleaned);
  const allowed = role ? new Set(intentsForRole(role)) : null;

  const coreIntents = new Set<ParsedCommand['intent']>([
    'help',
    'need_water',
    'machine_failure',
    'construction_hazard',
    'volume_up',
    'volume_down',
  ]);

  if (coreIntents.has(prediction.intent as ParsedCommand['intent'])) {
    const matched = prediction.intent as Exclude<ParsedCommand['intent'], 'unknown'>;
    if (allowed && !allowed.has(matched)) {
      return {
        intent: 'unknown',
        label: 'Not permitted for this role',
        reply: `Only ${phrasesForRole(role!).join(' and ')} commands are available for the ${role} role.`,
        confidence: prediction.confidence,
        detectedLanguage: prediction.detectedLanguage,
      };
    }

    switch (matched) {
      case 'help':
        return {
          intent: 'help',
          label: 'Emergency help',
          reply: localizeReply(
            prediction.detectedLanguage,
            'Emergency alert sent. Help is on the way.',
            'Emergency alert anuppittaen. Udhavi seekiram varum.',
            'அவசர எச்சரிக்கை அனுப்பப்பட்டது. உதவி வருகிறது.',
          ),
          confidence: prediction.confidence,
          detectedLanguage: prediction.detectedLanguage,
        };
      case 'need_water':
        return {
          intent: 'need_water',
          label: 'Patient request: Water',
          reply: localizeReply(
            prediction.detectedLanguage,
            'Water request alert sent to the admin immediately.',
            'Thanni request admin-ku udane anuppittaen.',
            'தண்ணீர் கோரிக்கை நிர்வாகிக்கு உடனே அனுப்பப்பட்டது.',
          ),
          confidence: prediction.confidence,
          detectedLanguage: prediction.detectedLanguage,
        };
      case 'machine_failure':
        return {
          intent: 'machine_failure',
          label: 'Report machine failure',
          reply: localizeReply(
            prediction.detectedLanguage,
            'Machine failure report submitted to the admin.',
            'Machine failure report admin-ku anuppittaen.',
            'இயந்திரப் பழுது புகார் நிர்வாகிக்கு அனுப்பப்பட்டது.',
          ),
          confidence: prediction.confidence,
          detectedLanguage: prediction.detectedLanguage,
        };
      case 'construction_hazard':
        return {
          intent: 'construction_hazard',
          label: 'Report construction hazard',
          reply: localizeReply(
            prediction.detectedLanguage,
            'Construction hazard report submitted to the admin.',
            'Safety hazard report admin-ku anuppittaen.',
            'பாதுகாப்பு ஆபத்து புகார் நிர்வாகிக்கு அனுப்பப்பட்டது.',
          ),
          confidence: prediction.confidence,
          detectedLanguage: prediction.detectedLanguage,
        };
      case 'volume_up':
        return {
          intent: 'volume_up',
          label: 'Volume up',
          commandType: 'VOLUME_UP',
          reply: localizeReply(
            prediction.detectedLanguage,
            'Volume up command sent to your device.',
            'Volume athigam panna command anuppittaen.',
            'ஒலி அளவை அதிகரிக்கும் கட்டளை அனுப்பப்பட்டது.',
          ),
          confidence: prediction.confidence,
          detectedLanguage: prediction.detectedLanguage,
        };
      case 'volume_down':
        return {
          intent: 'volume_down',
          label: 'Volume down',
          commandType: 'VOLUME_DOWN',
          reply: localizeReply(
            prediction.detectedLanguage,
            'Volume down command sent to your device.',
            'Volume kammi panna command anuppittaen.',
            'ஒலி அளவைக் குறைக்கும் கட்டளை அனுப்பப்பட்டது.',
          ),
          confidence: prediction.confidence,
          detectedLanguage: prediction.detectedLanguage,
        };
    }
  }

  const hint = role
    ? phrasesForRole(role).map((p) => `"${p}"`).join(', ')
    : approvedPhrases.map((p) => `"${p}"`).join(', ');
  return {
    intent: 'unknown',
    label: 'Unknown command',
    reply: `Not recognized. Try English, Tamil, or Tanglish phrases like: ${hint}.`,
    confidence: prediction.confidence,
    detectedLanguage: prediction.detectedLanguage,
  };
}

// ---------------------------------------------------------------------------
// Own-Laptop & Partner-Device Accessibility Action Parsers (Multilingual)
// ---------------------------------------------------------------------------

export type AccessibilityAction =
  | 'VOLUME_UP'
  | 'VOLUME_DOWN'
  | 'BRIGHTNESS_UP'
  | 'BRIGHTNESS_DOWN'
  | 'NEXT_TAB'
  | 'PREV_TAB'
  | 'CLOSE_TAB'
  | 'CREATE_FOLDER';

export interface ParsedAccessibilityCommand {
  valid: boolean;
  action?: AccessibilityAction;
  folderName?: string;
  label: string;
  reply: string;
  validationNote: string;
  confidence: number;
  detectedLanguage: PredictedLanguage;
}

export function sanitizeFolderName(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return (cleaned || 'VOXACT_New_Folder').slice(0, 40);
}

export function parseAccessibilityCommand(text: string): ParsedAccessibilityCommand {
  const p = predictMultilingualIntent(text);
  const lang = p.detectedLanguage;

  switch (p.intent) {
    case 'volume_up':
      return {
        valid: true,
        action: 'VOLUME_UP',
        label: 'Increase Volume (+5%)',
        reply: localizeReply(lang, 'Increasing system volume by 5%.', 'Volume 5% kooturen.', 'ஒலி அளவு 5% அதிகரிக்கப்படுகிறது.'),
        validationNote: 'Allowlisted OS audio scalar action (VOLUME_UP)',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'volume_down':
      return {
        valid: true,
        action: 'VOLUME_DOWN',
        label: 'Decrease Volume (-5%)',
        reply: localizeReply(lang, 'Decreasing system volume by 5%.', 'Volume 5% kammi pannuren.', 'ஒலி அளவு 5% குறைக்கப்படுகிறது.'),
        validationNote: 'Allowlisted OS audio scalar action (VOLUME_DOWN)',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'brightness_up':
      return {
        valid: true,
        action: 'BRIGHTNESS_UP',
        label: 'Increase Brightness (+10%)',
        reply: localizeReply(lang, 'Increasing screen brightness by 10%.', 'Screen velicham 10% kooturen.', 'திரை வெளிச்சம் 10% அதிகரிக்கப்படுகிறது.'),
        validationNote: 'Allowlisted Windows WMI brightness step (+10%)',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'brightness_down':
      return {
        valid: true,
        action: 'BRIGHTNESS_DOWN',
        label: 'Decrease Brightness (-10%)',
        reply: localizeReply(lang, 'Decreasing screen brightness by 10%.', 'Screen velicham 10% kammi pannuren.', 'திரை வெளிச்சம் 10% குறைக்கப்படுகிறது.'),
        validationNote: 'Allowlisted Windows WMI brightness step (-10%)',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'next_tab':
      return {
        valid: true,
        action: 'NEXT_TAB',
        label: 'Next Browser Tab',
        reply: localizeReply(lang, 'Switching to the next browser tab.', 'Adutha browser tab-ku maaruren.', 'அடுத்த உலாவி பக்கத்திற்கு மாறுகிறது.'),
        validationNote: 'Allowlisted browser hotkey Ctrl+Tab',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'prev_tab':
      return {
        valid: true,
        action: 'PREV_TAB',
        label: 'Previous Browser Tab',
        reply: localizeReply(lang, 'Switching to the previous browser tab.', 'Munnadi browser tab-ku poren.', 'முந்தைய உலாவி பக்கத்திற்கு செல்கிறது.'),
        validationNote: 'Allowlisted browser hotkey Ctrl+Shift+Tab',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'close_tab':
      return {
        valid: true,
        action: 'CLOSE_TAB',
        label: 'Close Browser Tab',
        reply: localizeReply(lang, 'Closing the active browser tab.', 'Indha browser tab-a mooduren.', 'தற்போதைய உலாவி பக்கம் மூடப்படுகிறது.'),
        validationNote: 'Allowlisted browser hotkey Ctrl+W',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'create_folder': {
      const folderName = sanitizeFolderName(p.folderName ?? '');
      return {
        valid: true,
        action: 'CREATE_FOLDER',
        folderName,
        label: `Create Folder (${folderName})`,
        reply: localizeReply(
          lang,
          `Created folder "${folderName}" inside VOXACT_Folders.`,
          `"${folderName}" folder VOXACT_Folders ulla create pannittaen.`,
          `"${folderName}" கோப்புறை VOXACT_Folders உள்ளே உருவாக்கப்பட்டது.`,
        ),
        validationNote: `Sandboxed mkdir inside Desktop/VOXACT_Folders (${folderName})`,
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    }
    default:
      return {
        valid: false,
        label: 'Blocked by Safety Validator',
        reply: 'Command not recognized or blocked. Speak naturally in English, Tamil, or Tanglish (volume, brightness, browser tabs, or create folder).',
        validationNote: 'Rejected: not in accessibility allowlist',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
  }
}

export type ParentalRemoteAction =
  | 'CLOSE_GAME_APP'
  | 'CLOSE_TAB'
  | 'NEXT_TAB'
  | 'PREV_TAB'
  | 'VOLUME_UP'
  | 'VOLUME_DOWN'
  | 'BRIGHTNESS_UP'
  | 'BRIGHTNESS_DOWN'
  | 'CREATE_FOLDER';

export function parseParentalRemoteCommand(text: string): {
  valid: boolean;
  action?: ParentalRemoteAction;
  folderName?: string;
  label: string;
  reply: string;
  confidence: number;
  detectedLanguage: PredictedLanguage;
} {
  const p = predictMultilingualIntent(text);
  const lang = p.detectedLanguage;

  switch (p.intent) {
    case 'close_game':
      return {
        valid: true,
        action: 'CLOSE_GAME_APP',
        label: 'Close Child Gaming App & Tab',
        reply: localizeReply(
          lang,
          'Sent verified command to close the gaming session on partner device.',
          'Partner device-la game close panna command anuppittaen.',
          'துணை சாதனத்தில் விளையாட்டை மூட கட்டளை அனுப்பப்பட்டது.',
        ),
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    case 'close_tab':
      return { valid: true, action: 'CLOSE_TAB', label: 'Close Partner Browser Tab', reply: 'Sent close browser tab command to partner device.', confidence: p.confidence, detectedLanguage: lang };
    case 'next_tab':
      return { valid: true, action: 'NEXT_TAB', label: 'Next Partner Browser Tab', reply: 'Sent next browser tab command to partner device.', confidence: p.confidence, detectedLanguage: lang };
    case 'prev_tab':
      return { valid: true, action: 'PREV_TAB', label: 'Previous Partner Browser Tab', reply: 'Sent previous browser tab command to partner device.', confidence: p.confidence, detectedLanguage: lang };
    case 'volume_up':
      return { valid: true, action: 'VOLUME_UP', label: 'Partner Volume Up', reply: 'Sent volume up command to partner device.', confidence: p.confidence, detectedLanguage: lang };
    case 'volume_down':
      return { valid: true, action: 'VOLUME_DOWN', label: 'Partner Volume Down', reply: 'Sent volume down command to partner device.', confidence: p.confidence, detectedLanguage: lang };
    case 'brightness_up':
      return { valid: true, action: 'BRIGHTNESS_UP', label: 'Partner Brightness Up', reply: 'Sent brightness up command to partner device.', confidence: p.confidence, detectedLanguage: lang };
    case 'brightness_down':
      return { valid: true, action: 'BRIGHTNESS_DOWN', label: 'Partner Brightness Down', reply: 'Sent brightness down command to partner device.', confidence: p.confidence, detectedLanguage: lang };
    case 'create_folder': {
      const folderName = sanitizeFolderName(p.folderName ?? '');
      return {
        valid: true,
        action: 'CREATE_FOLDER',
        folderName,
        label: `Create Partner Folder (${folderName})`,
        reply: `Sent create folder "${folderName}" command to partner device.`,
        confidence: p.confidence,
        detectedLanguage: lang,
      };
    }
    default:
      return {
        valid: false,
        label: 'Unrecognized partner command',
        reply: 'Try speaking in English, Tamil, or Tanglish: close game, next/prev/close tab, brightness up/down, volume up/down, or create folder.',
        confidence: p.confidence,
        detectedLanguage: lang,
      };
  }
}

export type AdminRemoteCommand =
  | { kind: 'ASSIGN_TASK'; title: string }
  | {
      kind: 'WEB_ACTION';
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
    };

export function parseAdminVoiceCommand(text: string): {
  valid: boolean;
  command?: AdminRemoteCommand;
  label: string;
  reply: string;
  confidence: number;
  detectedLanguage: PredictedLanguage;
} {
  const cleaned = text.trim();
  const explicitAssign = cleaned.match(/^(?:assign task|create task|send task|remind user(?: to)?|velai sollu|velai anuppu)\s+(.+)$/i);
  if (explicitAssign && explicitAssign[1].trim().length > 1) {
    const title = explicitAssign[1].trim();
    return {
      valid: true,
      command: { kind: 'ASSIGN_TASK', title },
      label: `Assign Task: ${title}`,
      reply: `Assigned "${title}" — user receives an immediate web pop-up reminder.`,
      confidence: 0.96,
      detectedLanguage: predictMultilingualIntent(cleaned).detectedLanguage,
    };
  }

  const p = predictMultilingualIntent(cleaned);
  const lang = p.detectedLanguage;

  if (p.intent === 'assign_task' && p.taskTitle) {
    return {
      valid: true,
      command: { kind: 'ASSIGN_TASK', title: p.taskTitle },
      label: `Assign Task: ${p.taskTitle}`,
      reply: `Assigned "${p.taskTitle}" — user receives an immediate web pop-up reminder.`,
      confidence: p.confidence,
      detectedLanguage: lang,
    };
  }

  const actionMap: Partial<Record<typeof p.intent, AdminRemoteCommand & { kind: 'WEB_ACTION' }>> = {
    next_tab: { kind: 'WEB_ACTION', action: 'NEXT_TAB' },
    prev_tab: { kind: 'WEB_ACTION', action: 'PREV_TAB' },
    close_tab: { kind: 'WEB_ACTION', action: 'CLOSE_TAB' },
    send_reminder: { kind: 'WEB_ACTION', action: 'REMINDER_PING' },
    brightness_up: { kind: 'WEB_ACTION', action: 'BRIGHTNESS_UP' },
    brightness_down: { kind: 'WEB_ACTION', action: 'BRIGHTNESS_DOWN' },
    volume_up: { kind: 'WEB_ACTION', action: 'VOLUME_UP' },
    volume_down: { kind: 'WEB_ACTION', action: 'VOLUME_DOWN' },
    create_folder: { kind: 'WEB_ACTION', action: 'CREATE_FOLDER', folderName: sanitizeFolderName(p.folderName ?? '') },
  };

  const mapped = actionMap[p.intent];
  if (mapped) {
    return {
      valid: true,
      command: mapped,
      label: `Partner Action: ${mapped.action}`,
      reply: `Executed ${mapped.action.replace(/_/g, ' ').toLowerCase()} on user device.`,
      confidence: p.confidence,
      detectedLanguage: lang,
    };
  }

  return {
    valid: false,
    label: 'Unrecognized admin voice command',
    reply: 'Try in English, Tamil, or Tanglish: "Assign task <title>", "Next tab", "Close tab", "Brightness up", "Volume down", or "Create folder <name>".',
    confidence: p.confidence,
    detectedLanguage: lang,
  };
}
