import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function StatCard({
  icon: Icon,
  label,
  value,
  accent,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: number | string;
  accent: string;
  hint?: string;
}) {
  return (
    <div className="card card-hover p-5 animate-fade-up relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/50 to-transparent" />
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-slate-400 font-semibold">{label}</p>
          <p className="mt-1.5 font-display text-3xl font-bold tracking-tight text-white">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        <div className={`p-3 rounded-2xl border border-white/10 ${accent}`}>
          <Icon size={22} />
        </div>
      </div>
    </div>
  );
}

export function SectionCard({
  title,
  icon: Icon,
  action,
  children,
  className = '',
}: {
  title: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card p-5 sm:p-6 animate-fade-up relative overflow-hidden ${className}`}>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="flex items-center gap-2.5 font-display text-base font-semibold text-white">
          {Icon && (
            <span className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/25">
              <Icon size={16} className="text-cyan-400" />
            </span>
          )}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <Icon size={28} className="text-slate-600 mb-2" />
      <p className="text-sm text-slate-500">{text}</p>
    </div>
  );
}
