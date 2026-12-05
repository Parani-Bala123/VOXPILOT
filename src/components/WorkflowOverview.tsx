import { Layers, ShieldCheck, Cpu, ArrowRight } from 'lucide-react';
import { SectionCard } from '@/components/Cards';

const DOMAINS = [
  {
    name: 'Hospitals',
    flow: 'Patient speaks "Need water" or "Help me" -> Instant SOS/Service Alert on Admin laptop -> Admin acknowledges & dispatches help.',
  },
  {
    name: 'Industries & Construction',
    flow: 'Worker speaks "Report machine failure" or "Report construction hazard" -> Live safety ticket on Admin laptop -> Admin investigates & resolves.',
  },
  {
    name: 'Task Assignment (Web Only)',
    flow: 'Admin assigns task -> Real-time pop-up alert & reminder modal on User web dashboard. Zero OS actions performed on User system.',
  },
  {
    name: 'Parental Control (2-Laptop Paired)',
    flow: 'Child generates 6-digit Security Code at login -> Parent verifies code once -> Voice command ("Close game", "Next tab", "Volume") acts on Child laptop.',
  },
  {
    name: 'Own-Laptop Accessibility',
    flow: 'Differently-abled user speaks "Volume up", "Next tab", "Close tab", or "Create folder" -> Safety Validator -> Local Windows Assistant executes safely.',
  },
];

const STACK = [
  'Frontend: React 18, TypeScript, Tailwind CSS, Vite, Lucide Icons',
  'Voice & Audio: Web Speech API (STT) + Web Audio API (VAD meter) + SpeechSynthesis TTS + Optional Offline Vosk',
  'Real-Time & DB: Supabase PostgreSQL (RLS) + Supabase Realtime (Postgres Changes & Broadcast) + Deno Edge Functions',
  'Windows Agents: Python 3 + pycaw/comtypes (Volume) + Windows SendInput (Allowlisted Tab Hotkeys) + Sandboxed mkdir',
];

export function WorkflowOverview() {
  return (
    <div className="space-y-6">
      <SectionCard title="VOX PILOT Multi-Domain Workflow" icon={Layers}>
        <div className="grid sm:grid-cols-2 gap-3">
          {DOMAINS.map((d) => (
            <div key={d.name} className="rounded-xl border border-navy-600 bg-navy-800/50 p-4">
              <p className="text-sm font-semibold text-white flex items-center gap-2">
                <ArrowRight size={14} className="text-sky-400" /> {d.name}
              </p>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{d.flow}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="7-Stage Technical Stack & Safety Pipeline" icon={Cpu}>
        <p className="text-xs text-sky-300 font-medium mb-3">
          Audio capture → VAD / Push-to-talk → STT (Web Speech / Offline Vosk) → Intent parsing → Safety Validation → OS Action → User Feedback
        </p>
        <ul className="space-y-2">
          {STACK.map((item) => (
            <li key={item} className="flex items-start gap-2 text-xs text-slate-300">
              <ShieldCheck size={14} className="text-emerald-400 mt-0.5 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
