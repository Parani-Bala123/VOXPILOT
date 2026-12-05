import { useState } from 'react';
import {
  Radio, ShieldAlert, HardHat, Users, Baby, ArrowRight, Loader2, AlertTriangle,
  Globe2, Sparkles, Mic, ShieldCheck,
} from 'lucide-react';
import { isSupabaseConfigured, supabase, supabaseKey, supabaseUrl } from '@/lib/supabase';
import type { AppUser } from '@/lib/types';
import { LANGUAGE_OPTIONS } from '@/lib/i18n';
import { useLanguage } from '@/lib/languageStore';
import { ToastStack } from '@/components/Toast';
import { useToasts } from '@/lib/toast';

const DEMO_USERS: {
  role: string;
  label: string;
  name: string;
  email: string;
  icon: typeof Users;
  blurb: string;
  accent: string;
  tag: string;
}[] = [
  {
    role: 'admin',
    label: 'Admin Command',
    name: 'Dr. Sarah Admin',
    email: 'admin@voxact.demo',
    icon: ShieldAlert,
    tag: 'Hospital · Industry · Site',
    accent: 'from-rose-500/20 to-indigo-500/20 border-rose-400/30 text-rose-300',
    blurb: 'Receive live SOS & water alerts, triage reports, dispatch tasks & control partner web/system.',
  },
  {
    role: 'user',
    label: 'User / Patient / Worker',
    name: 'Alex Worker',
    email: 'user@voxact.demo',
    icon: HardHat,
    tag: 'Voice SOS · Tasks',
    accent: 'from-emerald-500/20 to-cyan-500/20 border-emerald-400/30 text-emerald-300',
    blurb: 'Speak in English, Tamil, or Tanglish for water, SOS, machine failures, tasks & accessibility.',
  },
  {
    role: 'parent',
    label: 'Parent Guardian',
    name: 'Priya Parent',
    email: 'parent@voxact.demo',
    icon: Users,
    tag: 'Security-Code Paired',
    accent: 'from-violet-500/20 to-amber-500/20 border-violet-400/30 text-violet-300',
    blurb: 'Verify child Security Code once, close games/tabs, adjust child brightness & volume by voice.',
  },
  {
    role: 'child',
    label: 'Child Device',
    name: 'Sam Child',
    email: 'child@voxact.demo',
    icon: Baby,
    tag: 'Transparent Guard',
    accent: 'from-cyan-500/20 to-sky-500/20 border-cyan-400/30 text-cyan-300',
    blurb: 'Generates a login Security Code for parent pairing, tracks activities & safe voice control.',
  },
];

const CAPABILITIES = [
  'English · தமிழ் · Tanglish AI NLU',
  '2-Laptop Partner Control',
  'Browser Tabs & Brightness',
  'Hospital & Site SOS',
  'Parental Security Code',
];

export function LoginScreen({
  onSignedIn,
  onBackToHome,
}: {
  onSignedIn: (user: AppUser) => void;
  onBackToHome?: () => void;
}) {
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null);
  const { toasts, toast } = useToasts();
  const { language, setLanguage, copy } = useLanguage();

  const hasPlaceholderConfig =
    /YOUR_|your_project/i.test(supabaseUrl) || /YOUR_|your_actual/i.test(supabaseKey);

  async function signInDemo(email: string) {
    if (!isSupabaseConfigured) {
      toast.push('error', 'Supabase environment variables are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY).');
      return;
    }
    if (hasPlaceholderConfig) {
      toast.push('error', 'Replace the placeholder value in .env with your real Supabase URL and API key, then restart the dev server.');
      return;
    }
    setLoadingEmail(email);
    const { data, error, status } = await supabase.from('app_users').select('*').eq('email', email).maybeSingle();
    setLoadingEmail(null);
    if (error) {
      if (status === 401 || /invalid api key/i.test(error.message)) {
        toast.push('error', 'Invalid Supabase API key (401). Check VITE_SUPABASE_ANON_KEY / VITE_SUPABASE_PUBLISHABLE_KEY in .env and restart the dev server.');
      } else if (error.code === '42P01' || error.code === 'PGRST205' || /app_users/i.test(error.message)) {
        toast.push('error', 'The app_users table was not found. Run supabase/schema.sql in your Supabase SQL Editor first.');
      } else {
        toast.push('error', `Could not load demo account: ${error.message}`);
      }
      return;
    }
    if (!data) {
      toast.push('error', `Demo user ${email} was not found in app_users. Run the seed INSERT in supabase/schema.sql.`);
      return;
    }
    onSignedIn(data as AppUser);
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Ambient neural aura */}
      <div className="pointer-events-none absolute -top-40 left-1/4 w-[28rem] h-[28rem] rounded-full bg-cyan-500/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 right-1/4 w-[28rem] h-[28rem] rounded-full bg-indigo-600/15 blur-3xl" />

      <div className="w-full max-w-4xl relative z-10">
        {/* Top language selector bar */}
        <div className="flex flex-wrap items-center justify-center gap-3 mb-6 animate-fade-up">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 border border-white/10 px-3.5 py-1.5 text-xs font-medium text-cyan-300 hover:text-white hover:border-cyan-400/40 transition-all"
            >
              ← Back to Home
            </button>
          )}
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 border border-white/10 p-1 backdrop-blur-xl">
            <Globe2 size={14} className="text-cyan-400 ml-2.5 mr-1" />
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLanguage(opt.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                  language === opt.id
                    ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Hero header */}
        <div className="text-center mb-8 animate-fade-up">
          <div className="inline-flex items-center gap-3 mb-4 px-4 py-2.5 rounded-2xl bg-slate-900/80 border border-cyan-400/30 shadow-lg shadow-cyan-950/30">
            <span className="p-2 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white">
              <Radio size={22} />
            </span>
            <span className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              VOX <span className="bg-gradient-to-r from-cyan-400 to-amber-300 bg-clip-text text-transparent">PILOT</span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/25">
              <Sparkles size={11} /> Neural Studio
            </span>
          </div>

          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Multilingual Voice-to-Action Platform
          </h1>
          <p className="text-slate-300 text-sm sm:text-base max-w-2xl mx-auto mt-2.5 leading-relaxed">
            {copy.tagline}
          </p>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {CAPABILITIES.map((cap) => (
              <span
                key={cap}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1 rounded-full bg-slate-900/70 border border-white/10 text-slate-300"
              >
                <Mic size={11} className="text-cyan-400" /> {cap}
              </span>
            ))}
          </div>
        </div>

        {(!isSupabaseConfigured || hasPlaceholderConfig) && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200 animate-fade-up">
            <AlertTriangle size={18} className="text-amber-400 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-amber-100">
                {hasPlaceholderConfig ? 'Placeholder Supabase key detected in .env' : 'Database connection not configured'}
              </p>
              <p className="text-xs text-amber-200/80 mt-1">
                Set <code className="bg-slate-950 px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> and{' '}
                <code className="bg-slate-950 px-1.5 py-0.5 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code> in{' '}
                <code className="bg-slate-950 px-1.5 py-0.5 rounded">.env</code>, then restart the dev server.
              </p>
            </div>
          </div>
        )}

        {/* Role Login Cards */}
        <div className="grid sm:grid-cols-2 gap-4">
          {DEMO_USERS.map((demo, index) => {
            const Icon = demo.icon;
            return (
              <button
                key={demo.email}
                onClick={() => signInDemo(demo.email)}
                disabled={loadingEmail !== null || !isSupabaseConfigured}
                style={{ animationDelay: `${index * 60}ms` }}
                className="card card-hover text-left p-5 group disabled:opacity-60 animate-fade-up relative overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className={`p-2.5 rounded-xl bg-gradient-to-br border ${demo.accent}`}>
                      <Icon size={20} />
                    </div>
                    <span className="text-[11px] font-medium text-slate-400 bg-slate-950/60 border border-white/10 rounded-full px-2.5 py-0.5">
                      {demo.tag}
                    </span>
                  </div>
                  {loadingEmail === demo.email ? (
                    <Loader2 size={18} className="text-cyan-400 animate-spin" />
                  ) : (
                    <ArrowRight size={18} className="text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-1 transition-all" />
                  )}
                </div>
                <p className="font-display text-lg font-bold text-white">{demo.label}</p>
                <p className="text-xs text-cyan-300/80 font-medium mb-2">{demo.name}</p>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{demo.blurb}</p>
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex items-center gap-2 text-xs text-slate-500 justify-center animate-fade-up">
          <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
          <p>{copy.demoNote}</p>
        </div>
      </div>

      <ToastStack toasts={toasts} dismiss={toast.dismiss} />
    </div>
  );
}
