import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Globe2,
  HeartPulse,
  HardHat,
  Lock,
  Mic,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
  Volume2,
  Waves,
  Zap,
} from 'lucide-react';
import { LANGUAGE_OPTIONS } from '@/lib/i18n';
import { useLanguage } from '@/lib/languageStore';

interface LandingPageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

const WORKFLOW_CARDS = [
  {
    title: 'Healthcare & Patient Care',
    tag: 'Hospital · Clinic',
    image: '/assets/healthcare-ai.jpg',
    icon: HeartPulse,
    description:
      'Patients request water, nurse assistance, or raise instant SOS alerts hands-free in English, Tamil, or Tanglish.',
  },
  {
    title: 'Industrial Operations',
    tag: 'Factory · Plant',
    image: '/assets/industrial-ai.jpg',
    icon: Cpu,
    description:
      'Engineers report machine failures, log safety hazards, and dispatch tasks without leaving the line.',
  },
  {
    title: 'Construction & Field Sites',
    tag: 'On-Site Safety',
    image: '/assets/construction-ai.jpg',
    icon: HardHat,
    description:
      'Workers trigger emergency alerts, request equipment, and coordinate with command decks in noisy environments.',
  },
  {
    title: 'Personal AI Desktop',
    tag: 'Productivity · Control',
    image: '/assets/personal-desktop-ai.jpg',
    icon: Volume2,
    description:
      'Control browser tabs, brightness, volume, and local system actions through natural voice commands.',
  },
];

export function LandingPage({ onGetStarted, onSignIn }: LandingPageProps) {
  const { language, setLanguage } = useLanguage();
  const [activeStep, setActiveStep] = useState<number>(0);

  const pipelineSteps = [
    {
      step: '01',
      title: 'Natural Voice Input',
      desc: 'Speak naturally in English, Tamil, or Tanglish. Continuous Web Speech recognition captures intent in real time.',
      sample: '"Can you help me? I need some water."',
    },
    {
      step: '02',
      title: 'AI NLU & Authorization',
      desc: 'Multilingual NLU classifies urgency, extracts parameters, and validates role permissions before execution.',
      sample: 'Intent: ASSISTANCE_REQUEST · Priority: Normal · Authorized',
    },
    {
      step: '03',
      title: 'Verified Action & Response',
      desc: 'Executes the digital or physical workflow, logs to Supabase, notifies responders, and speaks confirmation.',
      sample: 'Dispatched to Command Deck · Voice reply delivered',
    },
  ];

  return (
    <div className="min-h-screen bg-[#060b18] text-slate-100 overflow-x-hidden">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#060b18]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-amber-400 p-[1px] shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full rounded-[11px] bg-[#060b18] flex items-center justify-center">
                <Radio className="w-5 h-5 text-cyan-400" />
              </div>
            </div>
            <div>
              <span className="font-display font-bold tracking-tight text-lg text-white">VOX PILOT</span>
              <span className="hidden sm:inline-block ml-2 text-[11px] uppercase tracking-widest text-amber-300/90 font-semibold">
                Voice-to-Action AI
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm text-slate-300">
            <a href="#what-is" className="hover:text-cyan-300 transition-colors">Platform</a>
            <a href="#how-it-works" className="hover:text-cyan-300 transition-colors">How It Works</a>
            <a href="#workflows" className="hover:text-cyan-300 transition-colors">Workflows</a>
            <a href="#security" className="hover:text-cyan-300 transition-colors">Security</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <label className="hidden sm:flex items-center gap-1.5 bg-slate-900/90 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-slate-300">
              <Globe2 className="w-3.5 h-3.5 text-cyan-400" />
              <select
                aria-label="Select language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as typeof language)}
                className="bg-transparent text-slate-100 focus:outline-none cursor-pointer"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-slate-900 text-slate-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={onSignIn} className="btn-secondary text-xs sm:text-sm px-3.5 py-2">
              Sign In
            </button>
            <button
              onClick={onGetStarted}
              className="inline-flex items-center gap-1.5 bg-gradient-to-r from-cyan-400 to-amber-400 hover:from-cyan-300 hover:to-amber-300 text-slate-950 font-semibold rounded-xl px-4 py-2 text-xs sm:text-sm shadow-lg shadow-cyan-500/20 transition-all"
            >
              Get Started <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* 1. Hero Section */}
      <section className="relative pt-14 pb-20 lg:pt-20 lg:pb-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-300">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Enterprise & Accessibility Voice-to-Action AI</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">
              <span className="text-white">VOX PILOT</span>
              <span className="block mt-2 bg-gradient-to-r from-cyan-300 via-white to-amber-300 bg-clip-text text-transparent text-3xl sm:text-4xl lg:text-[2.65rem]">
                Your Voice. Your Control. Your Independence.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
              An intelligent Voice-to-Action platform that transforms the way people interact with technology,
              request assistance, and control their digital environment.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                onClick={onGetStarted}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-cyan-400 to-amber-400 hover:from-cyan-300 hover:to-amber-300 text-slate-950 font-bold rounded-xl px-6 py-3.5 text-sm shadow-xl shadow-cyan-500/25 transition-all active:scale-[0.98]"
              >
                Get Started <ArrowRight className="w-4 h-4" />
              </button>
              <button onClick={onSignIn} className="btn-secondary px-6 py-3.5 text-sm">
                Sign In to Workspace
              </button>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10 max-w-lg">
              <div>
                <p className="text-xs text-slate-400">Languages</p>
                <p className="text-sm font-semibold text-white mt-0.5">EN · தமிழ் · Tanglish</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Workspaces</p>
                <p className="text-sm font-semibold text-white mt-0.5">4 Role-Based Decks</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Security</p>
                <p className="text-sm font-semibold text-emerald-300 mt-0.5">Verified & Paired</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="relative rounded-3xl border border-white/15 bg-slate-900/60 p-3 shadow-2xl shadow-cyan-950/50 backdrop-blur-xl">
              <img
                src="/assets/hero-voice-ai.jpg"
                alt="VOX PILOT futuristic AI voice assistant sound-wave interface"
                className="w-full h-auto rounded-2xl object-cover aspect-[16/11]"
              />
              {/* Floating AI Interface Elements */}
              <div className="hidden sm:flex items-center gap-2.5 absolute -bottom-5 -left-4 rounded-2xl border border-cyan-400/30 bg-[#0b1326]/95 px-4 py-3 shadow-xl backdrop-blur-md">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
                  <Mic className="w-4 h-4 text-cyan-300 animate-pulse" />
                </div>
                <div>
                  <p className="text-[11px] text-cyan-300 font-semibold uppercase tracking-wider">Live Voice Pipeline</p>
                  <p className="text-xs text-slate-200">"I need some water" → Dispatched</p>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-2.5 absolute -top-4 -right-3 rounded-2xl border border-amber-400/30 bg-[#0b1326]/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md">
                <Waves className="w-4 h-4 text-amber-300" />
                <span className="text-xs font-medium text-slate-200">Connected Devices Active</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. What is VOX PILOT? */}
      <section id="what-is" className="py-16 border-t border-white/10 bg-slate-950/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">What is VOX PILOT?</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mt-2">
              Natural speech converted into validated, authorized digital actions.
            </h2>
            <p className="text-slate-300 mt-4 leading-relaxed">
              Unlike generic voice assistants that only answer trivia, VOX PILOT bridges spoken human intent with
              real-world workflows—raising hospital SOS alerts, dispatching industrial tasks, managing parental
              device permissions, and controlling local system actions safely.
            </p>
          </div>
        </div>
      </section>

      {/* 3. How Voice-to-Action Works */}
      <section id="how-it-works" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">How Voice-to-Action Works</p>
              <h2 className="font-display text-3xl font-bold text-white mt-2">Three-stage neural execution pipeline</h2>
            </div>
            <p className="text-sm text-slate-400 max-w-md">
              Click any stage to inspect how spoken instructions are validated and executed.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {pipelineSteps.map((item, idx) => {
              const selected = activeStep === idx;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  className={`text-left card p-6 transition-all ${
                    selected ? 'border-cyan-400/60 ring-1 ring-cyan-400/30 bg-slate-900/90' : 'hover:border-white/20'
                  }`}
                >
                  <span className="text-xs font-mono font-bold text-cyan-400">STAGE {item.step}</span>
                  <h3 className="font-display text-lg font-bold text-white mt-2">{item.title}</h3>
                  <p className="text-sm text-slate-300 mt-2 leading-relaxed">{item.desc}</p>
                  <div className="mt-4 rounded-xl bg-slate-950/80 border border-white/10 px-3 py-2 text-xs font-mono text-amber-300">
                    {item.sample}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Platform Capabilities & 5. Accessibility and Independence */}
      <section className="py-20 border-t border-white/10 bg-slate-950/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6">
            <img
              src="/assets/accessibility-voice.jpg"
              alt="Person interacting with voice-controlled accessibility technology"
              className="w-full rounded-3xl border border-white/10 shadow-2xl object-cover aspect-[16/11]"
            />
          </div>
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Accessibility & Independence</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Designed for every voice, every ability, and every environment.
            </h2>
            <p className="text-slate-300 leading-relaxed">
              VOX PILOT empowers patients, field workers, and families with large touch targets, high-contrast
              interfaces, multilingual speech recognition, and hands-free emergency escalation.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {[
                'English, Tamil & Tanglish NLU',
                'One-tap & Voice SOS Alerts',
                'Large-text & High-contrast Modes',
                'Real-time Spoken Confirmations',
              ].map((cap) => (
                <div key={cap} className="flex items-center gap-2.5 text-sm text-slate-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{cap}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 6. Intelligent Assistance Workflows */}
      <section id="workflows" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Intelligent Assistance Workflows</p>
            <h2 className="font-display text-3xl font-bold text-white mt-2">Built for high-trust domains</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {WORKFLOW_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.title} className="card overflow-hidden flex flex-col">
                  <img src={card.image} alt={card.title} className="w-full h-52 object-cover border-b border-white/10" />
                  <div className="p-6 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">{card.tag}</span>
                      <Icon className="w-4 h-4 text-amber-300" />
                    </div>
                    <h3 className="font-display text-xl font-bold text-white">{card.title}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{card.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. Connected Device Ecosystem */}
      <section className="py-20 border-t border-white/10 bg-slate-950/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-cyan-400">Connected Device Ecosystem</p>
            <h2 className="font-display text-3xl font-bold text-white">
              Transparent family pairing & 2-laptop partner control.
            </h2>
            <p className="text-slate-300 leading-relaxed">
              Parents pair with child devices using a one-time 6-digit Security Code to approve requests, manage
              screen time, and send safe device commands—while children see a clear, transparent status indicator.
            </p>
            <div className="flex items-center gap-4 pt-2">
              <div className="card px-4 py-3 flex items-center gap-2.5">
                <Users className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-medium text-slate-200">Parent-Child Pairing</span>
              </div>
              <div className="card px-4 py-3 flex items-center gap-2.5">
                <Zap className="w-4 h-4 text-amber-300" />
                <span className="text-xs font-medium text-slate-200">Supabase Realtime</span>
              </div>
            </div>
          </div>
          <div className="lg:col-span-6">
            <img
              src="/assets/family-connected-ai.jpg"
              alt="Connected family and device assistance"
              className="w-full rounded-3xl border border-white/10 shadow-2xl object-cover aspect-[16/11]"
            />
          </div>
        </div>
      </section>

      {/* 8. Security and Privacy */}
      <section id="security" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="card p-8 sm:p-10 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="space-y-2">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
              <h3 className="font-display text-lg font-bold text-white">Role-Based Authorization</h3>
              <p className="text-sm text-slate-300">
                Every workspace—Admin, User, Parent, and Child—enforces strict role boundaries and action validation.
              </p>
            </div>
            <div className="space-y-2">
              <Lock className="w-6 h-6 text-cyan-400" />
              <h3 className="font-display text-lg font-bold text-white">Security-Code Pairing</h3>
              <p className="text-sm text-slate-300">
                Child devices generate a session Security Code that parents verify before any remote command is sent.
              </p>
            </div>
            <div className="space-y-2">
              <Radio className="w-6 h-6 text-amber-300" />
              <h3 className="font-display text-lg font-bold text-white">Audited Activity Logs</h3>
              <p className="text-sm text-slate-300">
                All emergency alerts, task dispatches, and device commands are recorded in real time.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 9. Call to Action */}
      <section className="py-16 border-t border-white/10 bg-gradient-to-b from-slate-950/60 to-[#060b18]">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-6">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Ready to experience Voice-to-Action AI?
          </h2>
          <p className="text-slate-300 max-w-2xl mx-auto">
            Launch into the Admin Command Center, User Workspace, Parent Guardian Hub, or Child Safe Space.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <button
              onClick={onGetStarted}
              className="inline-flex items-center gap-2 bg-gradient-to-r from-cyan-400 to-amber-400 hover:from-cyan-300 hover:to-amber-300 text-slate-950 font-bold rounded-xl px-7 py-3.5 text-sm shadow-xl shadow-cyan-500/20 transition-all"
            >
              Get Started <ArrowRight className="w-4 h-4" />
            </button>
            <button onClick={onSignIn} className="btn-secondary px-7 py-3.5 text-sm">
              Sign In
            </button>
          </div>
        </div>
      </section>

      {/* 10. Footer */}
      <footer className="border-t border-white/10 py-8 text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-cyan-400" />
            <span className="font-semibold text-slate-200">VOX PILOT</span>
            <span>· Your Voice. Your Control. Your Independence.</span>
          </div>
          <p>Voice-to-Action AI Platform · English · தமிழ் · Tanglish</p>
        </div>
      </footer>
    </div>
  );
}
