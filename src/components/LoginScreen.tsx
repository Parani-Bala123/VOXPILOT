import { useState } from 'react';
import { Radio, ShieldAlert, HardHat, Users, Baby, ArrowRight, Loader2, AlertTriangle } from 'lucide-react';
import { isSupabaseConfigured, supabase, supabaseKey, supabaseUrl } from '@/lib/supabase';
import type { AppUser } from '@/lib/types';
import { ToastStack } from '@/components/Toast';
import { useToasts } from '@/lib/toast';

const DEMO_USERS: { role: string; label: string; name: string; email: string; icon: typeof Users; blurb: string }[] = [
  { role: 'admin', label: 'Admin', name: 'Dr. Sarah Admin', email: 'admin@voxact.demo', icon: ShieldAlert, blurb: 'Oversee alerts, reports and task assignment across every domain' },
  { role: 'user', label: 'User', name: 'Alex Worker', email: 'user@voxact.demo', icon: HardHat, blurb: 'View assigned tasks, raise emergencies and report issues by voice' },
  { role: 'parent', label: 'Parent', name: 'Priya Parent', email: 'parent@voxact.demo', icon: Users, blurb: 'Review child device status and decide access requests' },
  { role: 'child', label: 'Child', name: 'Sam Child', email: 'child@voxact.demo', icon: Baby, blurb: 'See assigned activities and request permissions safely' },
];

export function LoginScreen({ onSignedIn }: { onSignedIn: (user: AppUser) => void }) {
  const [loadingEmail, setLoadingEmail] = useState<string | null>(null);
  const { toasts, toast } = useToasts();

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
    <div className="min-h-screen bg-navy-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Ambient background accents */}
      <div className="pointer-events-none absolute -top-32 -left-32 w-96 h-96 rounded-full bg-sky-600/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-sky-500/10 blur-3xl" />

      <div className="w-full max-w-3xl relative">
        <div className="text-center mb-10 animate-fade-up">
          <div className="inline-flex items-center gap-3 mb-4 p-3 rounded-2xl bg-sky-600/15 border border-sky-500/30">
            <Radio size={28} className="text-sky-400" />
            <span className="font-display text-4xl font-extrabold tracking-tight text-white">
              VOX<span className="text-sky-400">ACT</span>
            </span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mb-2">Voice to Action</h1>
          <p className="text-slate-400 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
            Speak, and the platform acts. Emergency alerts, safety reports, task assignment and
            device control — powered by your voice.
          </p>
        </div>

        {(!isSupabaseConfigured || hasPlaceholderConfig) && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200 animate-fade-up">
            <AlertTriangle size={18} className="text-amber-400 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-amber-100">
                {hasPlaceholderConfig ? 'Placeholder Supabase key detected in .env' : 'Database connection not configured'}
              </p>
              <p className="text-xs text-amber-200/80 mt-1">
                {hasPlaceholderConfig ? (
                  <>
                    Replace the placeholder value in <code className="bg-navy-900 px-1.5 py-0.5 rounded">.env</code> with your real{' '}
                    <code className="bg-navy-900 px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> and{' '}
                    <code className="bg-navy-900 px-1.5 py-0.5 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code> (or{' '}
                    <code className="bg-navy-900 px-1.5 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code>), then restart the dev server.
                  </>
                ) : (
                  <>
                    Create a <code className="bg-navy-900 px-1.5 py-0.5 rounded">.env</code> file with{' '}
                    <code className="bg-navy-900 px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> and{' '}
                    <code className="bg-navy-900 px-1.5 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> (or{' '}
                    <code className="bg-navy-900 px-1.5 py-0.5 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code>) to enable demo sign-in.
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          {DEMO_USERS.map((demo, index) => {
            const Icon = demo.icon;
            return (
              <button
                key={demo.email}
                onClick={() => signInDemo(demo.email)}
                disabled={loadingEmail !== null || !isSupabaseConfigured}
                style={{ animationDelay: `${index * 70}ms` }}
                className="card card-hover text-left p-5 group disabled:opacity-60 animate-fade-up"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2.5 rounded-xl bg-sky-600/15 border border-sky-500/30">
                    <Icon size={20} className="text-sky-400" />
                  </div>
                  {loadingEmail === demo.email ? (
                    <Loader2 size={18} className="text-sky-400 animate-spin" />
                  ) : (
                    <ArrowRight size={18} className="text-slate-600 group-hover:text-sky-400 group-hover:translate-x-1 transition-all" />
                  )}
                </div>
                <p className="font-display font-semibold text-white">{demo.label}</p>
                <p className="text-xs text-slate-500 mb-2">{demo.name}</p>
                <p className="text-sm text-slate-400 leading-relaxed">{demo.blurb}</p>
              </button>
            );
          })}
        </div>

        <div className="mt-8 flex items-start gap-2.5 text-xs text-slate-500 justify-center animate-fade-up">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500/70" />
          <p className="max-w-lg leading-relaxed">
            Demo environment: these are one-click demo accounts, not real passwords. Device control
            is limited to volume up/down on a registered Windows device running the VOXACT agent.
          </p>
        </div>
      </div>

      <ToastStack toasts={toasts} dismiss={toast.dismiss} />
    </div>
  );
}
