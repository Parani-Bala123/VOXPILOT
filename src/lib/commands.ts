import type { CommandType, Role } from './types';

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
}

const PHRASES: { patterns: RegExp[]; intent: Exclude<ParsedCommand['intent'], 'unknown'> }[] = [
  { patterns: [/\b(need water|bring water|water please|want water|glass of water|patient needs water)\b/i], intent: 'need_water' },
  { patterns: [/\b(help me|emergency|need help|sos|call help|urgent help)\b/i], intent: 'help' },
  {
    patterns: [/\b(machine failure|machine failed|report machine failure|machine breakdown|machine broken|equipment failure)\b/i],
    intent: 'machine_failure',
  },
  {
    patterns: [/\b(construction hazard|report (a )?hazard|report construction hazard|workplace hazard|safety hazard|report accident)\b/i],
    intent: 'construction_hazard',
  },
  { patterns: [/\b(volume up|increase volume|turn up( the)? volume|raise volume|louder)\b/i], intent: 'volume_up' },
  { patterns: [/\b(volume down|decrease volume|turn down( the)? volume|lower volume|reduce volume|quieter)\b/i], intent: 'volume_down' },
];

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

export function parseCommand(text: string, role?: Role): ParsedCommand {
  const cleaned = text.trim();
  const allowed = role ? new Set(intentsForRole(role)) : null;

  for (const entry of PHRASES) {
    if (entry.patterns.some((p) => p.test(cleaned))) {
      if (allowed && !allowed.has(entry.intent)) {
        return {
          intent: 'unknown',
          label: 'Not permitted for this role',
          reply: `Only ${phrasesForRole(role!).join(' and ')} commands are available for the ${role} role.`,
        };
      }

      switch (entry.intent) {
        case 'help':
          return { intent: 'help', label: 'Emergency help', reply: 'Emergency alert sent. Help is on the way.' };
        case 'need_water':
          return { intent: 'need_water', label: 'Patient request: Water', reply: 'Water request alert sent to the admin immediately.' };
        case 'machine_failure':
          return { intent: 'machine_failure', label: 'Report machine failure', reply: 'Machine failure report submitted to the admin.' };
        case 'construction_hazard':
          return { intent: 'construction_hazard', label: 'Report construction hazard', reply: 'Construction hazard report submitted to the admin.' };
        case 'volume_up':
          return { intent: 'volume_up', label: 'Volume up', commandType: 'VOLUME_UP', reply: 'Volume up command sent to your device.' };
        case 'volume_down':
          return { intent: 'volume_down', label: 'Volume down', commandType: 'VOLUME_DOWN', reply: 'Volume down command sent to your device.' };
      }
    }
  }

  const hint = role ? phrasesForRole(role).map((p) => `"${p}"`).join(', ') : approvedPhrases.map((p) => `"${p}"`).join(', ');
  return {
    intent: 'unknown',
    label: 'Unknown command',
    reply: `Not recognized. Try: ${hint}.`,
  };
}

// ---------------------------------------------------------------------------
// Additive parsers for Own-Laptop Accessibility, Parental Remote Control,
// and Admin Voice Dispatch
// ---------------------------------------------------------------------------

export type AccessibilityAction =
  | 'VOLUME_UP'
  | 'VOLUME_DOWN'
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
}

export function sanitizeFolderName(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return (cleaned || 'VOXACT_New_Folder').slice(0, 40);
}

export function parseAccessibilityCommand(text: string): ParsedAccessibilityCommand {
  const cleaned = text.trim();
  if (/\b(volume up|increase volume|turn up( the)? volume|raise volume|louder)\b/i.test(cleaned)) {
    return {
      valid: true,
      action: 'VOLUME_UP',
      label: 'Increase Volume (+5%)',
      reply: 'Increasing system volume by 5%.',
      validationNote: 'Allowlisted OS audio scalar action (VOLUME_UP)',
    };
  }
  if (/\b(volume down|decrease volume|turn down( the)? volume|lower volume|reduce volume|quieter)\b/i.test(cleaned)) {
    return {
      valid: true,
      action: 'VOLUME_DOWN',
      label: 'Decrease Volume (-5%)',
      reply: 'Decreasing system volume by 5%.',
      validationNote: 'Allowlisted OS audio scalar action (VOLUME_DOWN)',
    };
  }
  if (/\b(next tab|change tab|switch tab|forward tab)\b/i.test(cleaned)) {
    return {
      valid: true,
      action: 'NEXT_TAB',
      label: 'Next Browser Tab',
      reply: 'Switching to the next tab.',
      validationNote: 'Allowlisted hotkey Ctrl+Tab (no arbitrary input)',
    };
  }
  if (/\b(previous tab|prev tab|back tab|last tab)\b/i.test(cleaned)) {
    return {
      valid: true,
      action: 'PREV_TAB',
      label: 'Previous Browser Tab',
      reply: 'Switching to the previous tab.',
      validationNote: 'Allowlisted hotkey Ctrl+Shift+Tab',
    };
  }
  if (/\b(close tab|close this tab)\b/i.test(cleaned)) {
    return {
      valid: true,
      action: 'CLOSE_TAB',
      label: 'Close Active Tab',
      reply: 'Closing the current tab.',
      validationNote: 'Allowlisted hotkey Ctrl+W',
    };
  }
  const folderMatch = cleaned.match(/\b(?:create|make|new)\s+(?:a\s+)?folder(?:\s+(?:named|called)\s+|\s+)?([a-zA-Z0-9 _-]+)?/i);
  if (folderMatch) {
    const folderName = sanitizeFolderName(folderMatch[1] ?? '');
    return {
      valid: true,
      action: 'CREATE_FOLDER',
      folderName,
      label: `Create Folder (${folderName})`,
      reply: `Created safe folder "${folderName}" inside VOXACT_Folders.`,
      validationNote: `Sandboxed mkdir inside Desktop/VOXACT_Folders (${folderName})`,
    };
  }

  return {
    valid: false,
    label: 'Blocked by Safety Validator',
    reply: 'Command blocked. Supported commands: "Volume up", "Volume down", "Next tab", "Previous tab", "Close tab", "Create folder <name>".',
    validationNote: 'Rejected: not in local accessibility allowlist',
  };
}

export type ParentalRemoteAction =
  | 'CLOSE_GAME_APP'
  | 'CLOSE_TAB'
  | 'NEXT_TAB'
  | 'PREV_TAB'
  | 'VOLUME_UP'
  | 'VOLUME_DOWN';

export function parseParentalRemoteCommand(text: string): {
  valid: boolean;
  action?: ParentalRemoteAction;
  label: string;
  reply: string;
} {
  const cleaned = text.trim();
  if (/\b(close game|stop game|close gaming|close gaming app|close app|end game)\b/i.test(cleaned)) {
    return {
      valid: true,
      action: 'CLOSE_GAME_APP',
      label: 'Close Child Gaming App',
      reply: 'Sent verified command to close the gaming session on child device.',
    };
  }
  if (/\b(close tab)\b/i.test(cleaned)) {
    return { valid: true, action: 'CLOSE_TAB', label: 'Close Child Tab', reply: 'Sent close-tab command to child device.' };
  }
  if (/\b(next tab|change tab|switch tab)\b/i.test(cleaned)) {
    return { valid: true, action: 'NEXT_TAB', label: 'Change Child Tab', reply: 'Sent switch-tab command to child device.' };
  }
  if (/\b(previous tab|prev tab)\b/i.test(cleaned)) {
    return { valid: true, action: 'PREV_TAB', label: 'Previous Child Tab', reply: 'Sent previous-tab command to child device.' };
  }
  if (/\b(volume up|increase volume|louder)\b/i.test(cleaned)) {
    return { valid: true, action: 'VOLUME_UP', label: 'Child Volume Up', reply: 'Sent volume up command to child device.' };
  }
  if (/\b(volume down|decrease volume|lower volume|quieter)\b/i.test(cleaned)) {
    return { valid: true, action: 'VOLUME_DOWN', label: 'Child Volume Down', reply: 'Sent volume down command to child device.' };
  }
  return {
    valid: false,
    label: 'Unrecognized parental command',
    reply: 'Try: "Close game", "Close tab", "Next tab", "Volume up", or "Volume down".',
  };
}

export type AdminRemoteCommand =
  | { kind: 'ASSIGN_TASK'; title: string }
  | { kind: 'WEB_ACTION'; action: 'NEXT_TAB' | 'PREV_TAB' | 'CLOSE_TAB' | 'REMINDER_PING' };

export function parseAdminVoiceCommand(text: string): {
  valid: boolean;
  command?: AdminRemoteCommand;
  label: string;
  reply: string;
} {
  const cleaned = text.trim();
  const assignMatch = cleaned.match(/^(?:assign task|create task|send task|remind user(?: to)?)\s+(.+)$/i);
  if (assignMatch && assignMatch[1].trim().length > 1) {
    const title = assignMatch[1].trim();
    return {
      valid: true,
      command: { kind: 'ASSIGN_TASK', title },
      label: `Assign Task: ${title}`,
      reply: `Assigned "${title}" — user receives an immediate pop-up reminder.`,
    };
  }
  if (/\b(next tab|change tab|switch tab|change user tab|switch user tab)\b/i.test(cleaned)) {
    return {
      valid: true,
      command: { kind: 'WEB_ACTION', action: 'NEXT_TAB' },
      label: 'Switch User Web Tab',
      reply: 'Switched to the next tab on the user web dashboard.',
    };
  }
  if (/\b(previous tab|prev tab)\b/i.test(cleaned)) {
    return {
      valid: true,
      command: { kind: 'WEB_ACTION', action: 'PREV_TAB' },
      label: 'Previous User Web Tab',
      reply: 'Switched to the previous tab on the user web dashboard.',
    };
  }
  if (/\b(close tab|close user tab)\b/i.test(cleaned)) {
    return {
      valid: true,
      command: { kind: 'WEB_ACTION', action: 'CLOSE_TAB' },
      label: 'Close User Web Modal / Tab',
      reply: 'Sent close-tab signal to the user web dashboard.',
    };
  }
  if (/\b(send reminder|ping user|alert user)\b/i.test(cleaned)) {
    return {
      valid: true,
      command: { kind: 'WEB_ACTION', action: 'REMINDER_PING' },
      label: 'Send Pop-up Reminder',
      reply: 'Pop-up reminder sent to the user web dashboard.',
    };
  }
  return {
    valid: false,
    label: 'Unrecognized admin voice command',
    reply: 'Try: "Assign task <title>", "Switch user tab", "Close tab", or "Send reminder".',
  };
}
