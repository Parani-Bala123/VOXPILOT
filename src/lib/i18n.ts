export type AppLanguage = 'en' | 'tanglish' | 'ta';

export const LANGUAGE_OPTIONS: { id: AppLanguage; label: string; speechLang: string }[] = [
  { id: 'en', label: 'English', speechLang: 'en-US' },
  { id: 'tanglish', label: 'Tanglish', speechLang: 'en-IN' },
  { id: 'ta', label: 'தமிழ்', speechLang: 'ta-IN' },
];

export function speechLocaleForLanguage(lang: AppLanguage): string {
  return LANGUAGE_OPTIONS.find((l) => l.id === lang)?.speechLang ?? 'en-US';
}

export const UI_COPY: Record<
  AppLanguage,
  {
    tagline: string;
    voiceReady: string;
    voiceListening: string;
    voiceUnavailable: string;
    pushToTalk: string;
    speakHint: string;
    demoNote: string;
    overview: string;
    tasks: string;
    alerts: string;
    reports: string;
    activity: string;
    accessibility: string;
    workflow: string;
    voiceControl: string;
    deviceControl: string;
    requests: string;
    activities: string;
  }
> = {
  en: {
    tagline: 'Speak in English, Tamil, or Tanglish — VOXACT predicts your intent and acts in real time.',
    voiceReady: 'Voice ready',
    voiceListening: 'Listening',
    voiceUnavailable: 'Voice unavailable',
    pushToTalk: 'Tap & Speak (EN / TA / Tanglish)',
    speakHint: 'Speak naturally — e.g. "Increase brightness", "Thanni venum", or "Game ah moodu"',
    demoNote: 'Demo environment with role-scoped permissions and allowlisted device controls.',
    overview: 'Command Overview',
    tasks: 'Task Assignment',
    alerts: 'Emergency Alerts',
    reports: 'Issue Reports',
    activity: 'Recent Activity',
    accessibility: 'Own System Control',
    workflow: 'Workflow & Stack',
    voiceControl: 'Voice Control',
    deviceControl: 'Partner Device Control',
    requests: 'Action Requests',
    activities: 'My Activities',
  },
  tanglish: {
    tagline: 'English, Tamil, allathu Tanglish-la pesunga — VOXACT unga intent-a predict panni action edukkum.',
    voiceReady: 'Voice ready',
    voiceListening: 'Kekuthu…',
    voiceUnavailable: 'Voice illai',
    pushToTalk: 'Thottu Pesunga (Tanglish / EN)',
    speakHint: 'Natural-a pesunga — ex: "Velicham kootu", "Thanni venum", "Adutha tab po"',
    demoNote: 'Demo environment — role permissions & safe allowlisted device controls mattum.',
    overview: 'Overview',
    tasks: 'Tasks',
    alerts: 'Emergency Alerts',
    reports: 'Issue Reports',
    activity: 'Recent Activity',
    accessibility: 'Own Laptop Control',
    workflow: 'Workflow & Stack',
    voiceControl: 'Voice Control',
    deviceControl: 'Partner Device Control',
    requests: 'Permission Requests',
    activities: 'En Activities',
  },
  ta: {
    tagline: 'தமிழ், Tanglish அல்லது English-ல் பேசுங்கள் — VOXACT உங்கள் கருத்தைக் கணித்து உடனே செயல்படும்.',
    voiceReady: 'குரல் தயார்',
    voiceListening: 'கேட்கிறது…',
    voiceUnavailable: 'குரல் இல்லை',
    pushToTalk: 'தொட்டுப் பேசுங்கள் (தமிழ்)',
    speakHint: 'இயல்பாகப் பேசுங்கள் — எ.கா: "தண்ணீர் வேண்டும்", "வெளிச்சம் கூட்டு", "அடுத்த டேப்"',
    demoNote: 'பாதுகாப்பான அனுமதிப் பட்டியல் கொண்ட டெமோ சூழல்.',
    overview: 'மேலோட்டம்',
    tasks: 'பணிகள்',
    alerts: 'அவசர எச்சரிக்கைகள்',
    reports: 'புகார்கள்',
    activity: 'சமீபத்திய செயல்பாடு',
    accessibility: 'சொந்த கணினி கட்டுப்பாடு',
    workflow: 'செயல்முறை & தொழில்நுட்பம்',
    voiceControl: 'குரல் கட்டுப்பாடு',
    deviceControl: 'துணை சாதன கட்டுப்பாடு',
    requests: 'அனுமதி கோரிக்கைகள்',
    activities: 'என் செயல்பாடுகள்',
  },
};
