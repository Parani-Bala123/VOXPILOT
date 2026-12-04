import type { AppLanguage } from './i18n';

export type PredictedLanguage = AppLanguage;

export type UnifiedIntent =
  | 'help'
  | 'need_water'
  | 'machine_failure'
  | 'construction_hazard'
  | 'volume_up'
  | 'volume_down'
  | 'brightness_up'
  | 'brightness_down'
  | 'next_tab'
  | 'prev_tab'
  | 'close_tab'
  | 'close_game'
  | 'create_folder'
  | 'assign_task'
  | 'send_reminder'
  | 'unknown';

export interface NluPrediction {
  intent: UnifiedIntent;
  confidence: number;
  detectedLanguage: PredictedLanguage;
  matchedConcepts: string[];
  folderName?: string;
  taskTitle?: string;
}

type ConceptId =
  | 'INC'
  | 'DEC'
  | 'NEXT'
  | 'PREV'
  | 'CLOSE'
  | 'CREATE'
  | 'REQUEST'
  | 'REPORT'
  | 'VOLUME'
  | 'BRIGHTNESS'
  | 'TAB'
  | 'GAME'
  | 'FOLDER'
  | 'WATER'
  | 'EMERGENCY'
  | 'MACHINE'
  | 'HAZARD'
  | 'TASK';

const CONCEPT_LEXICON: Record<ConceptId, string[]> = {
  INC: [
    'up', 'increase', 'higher', 'more', 'boost', 'raise', 'louder', 'brighter', 'plus', 'max', 'high',
    'kootu', 'koodu', 'athigam', 'adhigam', 'jasthi', 'yethu', 'ethu', 'yeru', 'mela', 'erru', 'kuduthu',
    'கூட்டு', 'அதிகம்', 'அதிகரி', 'ஏற்று', 'மேலே', 'உயர்த்து',
  ],
  DEC: [
    'down', 'decrease', 'lower', 'less', 'reduce', 'quieter', 'softer', 'dim', 'dimmer', 'minus', 'low', 'min',
    'kammi', 'kami', 'korai', 'kurai', 'kora', 'kura', 'keela', 'kel', 'kuraichu', 'kammiya',
    'குறை', 'கம்மி', 'கீழே', 'தாழ்த்து', 'மங்கலாக்கு',
  ],
  NEXT: [
    'next', 'switch', 'change', 'forward', 'another', 'right', 'move',
    'adutha', 'aduthu', 'maaru', 'mathu', 'maathu', 'vera', 'pakkathu', 'po',
    'அடுத்த', 'மாற்று', 'வேறு', 'வலது',
  ],
  PREV: [
    'prev', 'previous', 'back', 'last', 'left', 'before', 'return',
    'munnadi', 'munna', 'pinna', 'pinnadi', 'thirumbu',
    'முந்தைய', 'பின்னால்', 'திரும்பு', 'இடது',
  ],
  CLOSE: [
    'close', 'stop', 'end', 'exit', 'shut', 'kill', 'off', 'quit', 'cut', 'terminate',
    'moodu', 'mudu', 'niruththu', 'niruthu', 'vendam', 'mudichu', 'aai', 'offpannu',
    'மூடு', 'நிறுத்து', 'முடி', 'அணை', 'வெளியேறு',
  ],
  CREATE: [
    'create', 'make', 'new', 'add', 'build', 'generate',
    'uruvaakku', 'uruvakku', 'pannu', 'podu', 'pudhu', 'puthiya', 'senju',
    'உருவாக்கு', 'புதிய', 'செய்யு', 'தொடங்கு',
  ],
  REQUEST: [
    'need', 'want', 'give', 'bring', 'please', 'get', 'ask', 'require', 'send',
    'venum', 'vendum', 'kudu', 'kodunga', 'thaa', 'tharunga', 'kondu', 'anuppu', 'kudunga',
    'வேண்டும்', 'வேணும்', 'கொடு', 'கொடுங்க', 'தா', 'தாங்க', 'அனுப்பு',
  ],
  REPORT: [
    'report', 'broken', 'failed', 'failure', 'fault', 'error', 'issue', 'problem', 'damaged', 'breakdown', 'stopped',
    'odanjiduchu', 'udanju', 'udanjiduchu', 'seiyala', 'poiduchu', 'prachanai', 'kettu', 'pukhar',
    'பழுது', 'உடைந்து', 'வேலைசெய்யல', 'பிரச்சனை', 'புகார்',
  ],
  VOLUME: [
    'volume', 'sound', 'audio', 'speaker', 'voice', 'music', 'loudness',
    'satham', 'sadham', 'sabdam', 'kural', 'paattu', 'osai',
    'சத்தம்', 'ஒலி', 'ஆடியோ', 'வால்யூம்', 'பாட்டு',
  ],
  BRIGHTNESS: [
    'brightness', 'bright', 'light', 'display', 'backlight', 'contrast', 'illumination',
    'velicham', 'velichum', 'velicam', 'oli', 'prakasam', 'thirai',
    'வெளிச்சம்', 'ஒளி', 'பிரகாசம்', 'திரை',
  ],
  TAB: [
    'tab', 'tabs', 'window', 'page', 'browser',
    'pakkam', 'thiraipakkam',
    'பக்கம்', 'டேப்', 'தாவல்',
  ],
  GAME: [
    'game', 'gaming', 'play', 'arcade', 'pubg', 'freefire', 'roblox', 'minecraft', 'app',
    'vilaiyattu', 'vilayattu', 'khel',
    'விளையாட்டு', 'கேம்', 'ஆட்டம்',
  ],
  FOLDER: [
    'folder', 'directory', 'dir', 'folders',
    'kottu', 'koppakam',
    'கோப்பு', 'போல்டர்', 'அடைவு',
  ],
  WATER: [
    'water', 'drink', 'thirsty', 'hydration', 'bottle', 'glass',
    'thanni', 'thanneer', 'tanni', 'dhanni', 'kudikka', 'thannir',
    'தண்ணீர்', 'தண்ணி', 'குடிக்க', 'நீர்',
  ],
  EMERGENCY: [
    'help', 'sos', 'emergency', 'urgent', 'rescue', 'pain', 'doctor', 'nurse', 'save', 'critical',
    'udavi', 'udhavi', 'uthavi', 'kaapathu', 'kapathu', 'avasaram', 'valikkuthu', 'vali',
    'உதவி', 'அவசரம்', 'காப்பாற்று', 'வலி', 'மருத்துவர்',
  ],
  MACHINE: [
    'machine', 'motor', 'engine', 'conveyor', 'pump', 'boiler', 'equipment', 'generator', 'lathe',
    'iyanthiram', 'yanthiram', 'yendhiram',
    'இயந்திரம்', 'மோட்டார்', 'கருவி',
  ],
  HAZARD: [
    'hazard', 'danger', 'accident', 'fire', 'smoke', 'leak', 'gas', 'fall', 'injury', 'construction', 'safety',
    'aabathu', 'abathu', 'vipathu', 'thee', 'puhai', 'kayam', 'kattidam',
    'ஆபத்து', 'விபத்து', 'தீ', 'புகை', 'காயம்',
  ],
  TASK: [
    'task', 'work', 'duty', 'job', 'assign', 'remind', 'reminder', 'alert',
    'velai', 'pani', 'sollu', 'nyabagam',
    'வேலை', 'பணி', 'நினைவூட்டல்', 'கடமை',
  ],
};

const TANGLISH_HINTS = new Set([
  'kootu', 'koodu', 'kammi', 'korai', 'kurai', 'thanni', 'thanneer', 'venum', 'vendum',
  'pannu', 'moodu', 'adutha', 'munnadi', 'velicham', 'satham', 'udavi', 'udhavi',
  'uruvaakku', 'odanjiduchu', 'seiyala', 'aabathu', 'velai', 'sollu', 'anuppu',
  'enakku', 'konjam', 'kudu', 'kodunga', 'thaa', 'maaru', 'mathu', 'pakkam', 'vilaiyattu',
]);

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[b.length];
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function detectLanguage(text: string): PredictedLanguage {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  const tokens = tokenize(text);
  if (tokens.some((t) => TANGLISH_HINTS.has(t))) return 'tanglish';
  return 'en';
}

function scoreConcepts(tokens: string[], rawLower: string): Record<ConceptId, number> {
  const scores = {} as Record<ConceptId, number>;
  const conceptIds = Object.keys(CONCEPT_LEXICON) as ConceptId[];

  for (const concept of conceptIds) {
    let best = 0;
    const words = CONCEPT_LEXICON[concept];
    for (const lexiconWord of words) {
      if (lexiconWord.includes(' ') && rawLower.includes(lexiconWord)) {
        best = Math.max(best, 1.0);
        continue;
      }
      for (const token of tokens) {
        if (token === lexiconWord) {
          best = Math.max(best, 1.0);
        } else if (token.length >= 4 && lexiconWord.length >= 4) {
          if (token.startsWith(lexiconWord) || lexiconWord.startsWith(token)) {
            best = Math.max(best, 0.88);
          } else if (!/[\u0B80-\u0BFF]/.test(token)) {
            const maxDist = token.length >= 7 ? 2 : 1;
            const dist = levenshtein(token, lexiconWord);
            if (dist <= maxDist) {
              best = Math.max(best, dist === 1 ? 0.82 : 0.72);
            }
          }
        }
      }
    }
    scores[concept] = best;
  }
  return scores;
}

function extractFolderEntity(raw: string): string {
  const cleaned = raw
    .replace(/\b(create|make|new|folder|directory|named|called|pudhu|puthiya|uruvaakku|uruvakku|pannu|podu|please|bro|konjam|ah|la)\b/gi, ' ')
    .replace(/[\u0B80-\u0BFF]+/g, ' ')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return (cleaned || 'VOXACT_New_Folder').slice(0, 40);
}

function extractTaskTitle(raw: string): string {
  const stripped = raw
    .replace(/^(?:assign task|create task|send task|remind user(?: to)?|velai sollu|velai anuppu|task)\s*/i, '')
    .trim();
  return stripped || raw.trim();
}

export function predictMultilingualIntent(text: string): NluPrediction {
  const raw = text.trim();
  const detectedLanguage = detectLanguage(raw);
  if (!raw) {
    return { intent: 'unknown', confidence: 0, detectedLanguage, matchedConcepts: [] };
  }

  const tokens = tokenize(raw);
  const c = scoreConcepts(tokens, raw.toLowerCase());
  const lower = raw.toLowerCase();

  // Conversational context hints (e.g., "too dark" -> brightness_up, "too loud" -> volume_down)
  if (/\b(too dark|romba irutta|irutta iruku|dark screen|cannot see|kannu theriyala|இருட்டா)\b/i.test(lower)) {
    c.BRIGHTNESS = Math.max(c.BRIGHTNESS, 0.9);
    c.INC = Math.max(c.INC, 0.9);
  }
  if (/\b(too bright|glare|kannu koosuthu|அதிக வெளிச்சம்)\b/i.test(lower)) {
    c.BRIGHTNESS = Math.max(c.BRIGHTNESS, 0.9);
    c.DEC = Math.max(c.DEC, 0.9);
  }
  if (/\b(too loud|romba satham|ear hurts|சத்தம் அதிகம்)\b/i.test(lower)) {
    c.VOLUME = Math.max(c.VOLUME, 0.9);
    c.DEC = Math.max(c.DEC, 0.9);
  }
  if (/\b(cannot hear|hear properly|kekala|சத்தம் கேட்கல)\b/i.test(lower)) {
    c.VOLUME = Math.max(c.VOLUME, 0.9);
    c.INC = Math.max(c.INC, 0.9);
  }

  const candidates: { intent: UnifiedIntent; score: number; concepts: ConceptId[] }[] = [
    {
      intent: 'need_water',
      score: c.WATER > 0.6 ? 0.75 + c.WATER * 0.2 + c.REQUEST * 0.1 + c.EMERGENCY * 0.05 : 0,
      concepts: ['WATER', 'REQUEST'],
    },
    {
      intent: 'help',
      score: c.EMERGENCY > 0.6 && c.WATER < 0.7 && c.HAZARD < 0.75 ? 0.72 + c.EMERGENCY * 0.22 + c.REQUEST * 0.08 : 0,
      concepts: ['EMERGENCY', 'REQUEST'],
    },
    {
      intent: 'machine_failure',
      score: c.MACHINE > 0.6 ? 0.68 + c.MACHINE * 0.2 + c.REPORT * 0.15 : 0,
      concepts: ['MACHINE', 'REPORT'],
    },
    {
      intent: 'construction_hazard',
      score: c.HAZARD > 0.6 ? 0.68 + c.HAZARD * 0.2 + c.REPORT * 0.15 : 0,
      concepts: ['HAZARD', 'REPORT'],
    },
    {
      intent: 'brightness_up',
      score: c.BRIGHTNESS > 0.6 && c.INC > 0.55 ? 0.65 + (c.BRIGHTNESS + c.INC) * 0.18 : 0,
      concepts: ['BRIGHTNESS', 'INC'],
    },
    {
      intent: 'brightness_down',
      score: c.BRIGHTNESS > 0.6 && c.DEC > 0.55 ? 0.65 + (c.BRIGHTNESS + c.DEC) * 0.18 : 0,
      concepts: ['BRIGHTNESS', 'DEC'],
    },
    {
      intent: 'volume_up',
      score: c.VOLUME > 0.6 && c.INC > 0.55 ? 0.65 + (c.VOLUME + c.INC) * 0.18 : c.INC > 0.85 && c.BRIGHTNESS < 0.5 && c.TAB < 0.5 ? 0.55 : 0,
      concepts: ['VOLUME', 'INC'],
    },
    {
      intent: 'volume_down',
      score: c.VOLUME > 0.6 && c.DEC > 0.55 ? 0.65 + (c.VOLUME + c.DEC) * 0.18 : c.DEC > 0.85 && c.BRIGHTNESS < 0.5 && c.TAB < 0.5 ? 0.55 : 0,
      concepts: ['VOLUME', 'DEC'],
    },
    {
      intent: 'close_game',
      score: c.GAME > 0.6 && c.CLOSE > 0.55 ? 0.7 + (c.GAME + c.CLOSE) * 0.15 : c.GAME > 0.75 ? 0.62 : 0,
      concepts: ['GAME', 'CLOSE'],
    },
    {
      intent: 'close_tab',
      score: c.TAB > 0.6 && c.CLOSE > 0.55 ? 0.68 + (c.TAB + c.CLOSE) * 0.16 : 0,
      concepts: ['TAB', 'CLOSE'],
    },
    {
      intent: 'prev_tab',
      score: c.TAB > 0.6 && c.PREV > 0.55 ? 0.68 + (c.TAB + c.PREV) * 0.16 : 0,
      concepts: ['TAB', 'PREV'],
    },
    {
      intent: 'next_tab',
      score: c.TAB > 0.6 && c.NEXT > 0.55 ? 0.68 + (c.TAB + c.NEXT) * 0.16 : 0,
      concepts: ['TAB', 'NEXT'],
    },
    {
      intent: 'create_folder',
      score: c.FOLDER > 0.6 ? 0.72 + c.FOLDER * 0.18 + c.CREATE * 0.1 : 0,
      concepts: ['FOLDER', 'CREATE'],
    },
    {
      intent: 'assign_task',
      score: c.TASK > 0.6 && (c.CREATE > 0.4 || c.REQUEST > 0.4 || tokens.length >= 3) ? 0.62 + c.TASK * 0.25 : 0,
      concepts: ['TASK', 'CREATE'],
    },
    {
      intent: 'send_reminder',
      score: c.TASK > 0.6 && tokens.length <= 3 ? 0.58 + c.TASK * 0.2 : 0,
      concepts: ['TASK'],
    },
  ];

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  if (!top || top.score < 0.55) {
    return {
      intent: 'unknown',
      confidence: Number((top?.score ?? 0).toFixed(2)),
      detectedLanguage,
      matchedConcepts: [],
    };
  }

  return {
    intent: top.intent,
    confidence: Math.min(0.99, Number(top.score.toFixed(2))),
    detectedLanguage,
    matchedConcepts: top.concepts.filter((id) => c[id] > 0.4),
    folderName: top.intent === 'create_folder' ? extractFolderEntity(raw) : undefined,
    taskTitle: top.intent === 'assign_task' ? extractTaskTitle(raw) : undefined,
  };
}
