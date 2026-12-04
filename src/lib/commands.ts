import type { CommandType, Role } from './types';

export interface ParsedCommand {
  intent:
    | 'help'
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
      return ['help', 'machine_failure', 'construction_hazard', 'volume_up', 'volume_down'];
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
