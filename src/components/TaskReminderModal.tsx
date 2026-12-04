import { BellRing, CheckCircle2, Play, X } from 'lucide-react';
import type { Task } from '@/lib/types';
import { timeAgo } from '@/lib/activity';
import { StatusBadge } from '@/components/Badge';

export function TaskReminderModal({
  task,
  onStart,
  onComplete,
  onDismiss,
}: {
  task: Task | null;
  onStart?: (task: Task) => void;
  onComplete?: (task: Task) => void;
  onDismiss: () => void;
}) {
  if (!task) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-navy-900 border-2 border-sky-500/60 shadow-2xl shadow-sky-950/60 p-6 animate-fade-up">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-sky-500/20 border border-sky-500/40 animate-pulse">
              <BellRing size={22} className="text-sky-400" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-sky-400 font-semibold">
                New Task Alert & Reminder
              </p>
              <h3 className="font-display text-lg font-bold text-white mt-0.5">{task.title}</h3>
            </div>
          </div>
          <button
            onClick={onDismiss}
            className="text-slate-400 hover:text-white p-1"
            aria-label="Dismiss reminder"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-navy-800/70 border border-navy-700 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="capitalize">Domain: {task.domain}</span>
            <StatusBadge status={task.status} />
          </div>
          {task.description && (
            <p className="text-sm text-slate-200 leading-relaxed">{task.description}</p>
          )}
          <p className="text-[11px] text-slate-500">
            Received {timeAgo(task.created_at)} · Web notification only (no OS actions performed)
          </p>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onDismiss}>
            Acknowledge
          </button>
          {onStart && task.status === 'pending' && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                onStart(task);
                onDismiss();
              }}
            >
              <Play size={14} /> Start Task
            </button>
          )}
          {onComplete && task.status !== 'completed' && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onComplete(task);
                onDismiss();
              }}
            >
              <CheckCircle2 size={14} /> Mark Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
