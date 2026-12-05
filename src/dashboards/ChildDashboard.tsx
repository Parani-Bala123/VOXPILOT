import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, ClipboardList, Send, Loader2, CheckCircle2, Clock,
  XCircle, ShieldCheck, Lock, KeyRound, RefreshCw, Gamepad2, ExternalLink, Accessibility,
} from 'lucide-react';
import type { ActionRequest, AppUser, Task, TaskStatus } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/activity';
import { createActionRequest, sendVolumeCommand, updateTaskStatus } from '@/lib/actions';
import type { JarvisPrediction } from '@/lib/aiPredictor';
import type { AccessibilityAction } from '@/lib/commands';
import { useLanguage } from '@/lib/languageStore';
import {
  LocalAgentOfflineError,
  executeLocalOrMobileAction,
  getOrCreateChildSecurityCode,
  playAlertChime,
  regenerateChildSecurityCode,
  subscribeRemoteBridge,
} from '@/lib/remoteBridge';
import { speakReply } from '@/lib/useVoice';
import { StatCard, SectionCard, EmptyState } from '@/components/Cards';
import { StatusBadge } from '@/components/Badge';
import { DashboardLayout } from '@/components/DashboardLayout';
import type { NavItem } from '@/components/DashboardLayout';
import { ToastStack } from '@/components/Toast';
import { useToasts } from '@/lib/toast';
import { useNotifications } from '@/lib/notifications';
import { JarvisAssistantCard } from '@/components/JarvisAssistantCard';
import { DEFAULT_DEVICE_ID, VoiceControlPanel } from '@/components/VoiceControlPanel';
import { AccessibilityControlPanel } from '@/components/AccessibilityControlPanel';
import { TaskReminderModal } from '@/components/TaskReminderModal';

type NavId = 'overview' | 'activities' | 'requests' | 'accessibility';

const ACTION_OPTIONS: { value: ActionRequest['action']; label: string }[] = [
  { value: 'extra_screen_time', label: 'Extra screen time' },
  { value: 'new_app_install', label: 'Install a new app' },
  { value: 'later_bedtime', label: 'Later bedtime' },
  { value: 'device_unmute', label: 'Enable voice volume control' },
];

export function ChildDashboard({ user, onSignOut }: { user: AppUser; onSignOut: () => void }) {
  const [active, setActive] = useState<NavId>('overview');
  const { toasts, toast } = useToasts();
  const notifications = useNotifications();
  const { copy } = useLanguage();
  const [voiceListening, setVoiceListening] = useState(false);

  const [securityCode, setSecurityCode] = useState(() => getOrCreateChildSecurityCode(user.id));
  const [gameOpen, setGameOpen] = useState(false);
  const [gameScore, setGameScore] = useState(0);
  const [lastParentNotice, setLastParentNotice] = useState<string | null>(null);
  const gamePopupRef = useRef<Window | null>(null);
  const [reminderTask, setReminderTask] = useState<Task | null>(null);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [requests, setRequests] = useState<ActionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<ActionRequest['action']>('extra_screen_time');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const loadAll = useCallback(async () => {
    const [t, r] = await Promise.all([
      supabase.from('tasks').select('*').or(`assigned_to.eq.${user.id},domain.eq.family`).order('created_at', { ascending: false }).limit(20),
      supabase.from('action_requests').select('*').eq('child_id', user.id).order('created_at', { ascending: false }).limit(20),
    ]);
    if (t.data) setTasks(t.data as Task[]);
    if (r.data) setRequests(r.data as ActionRequest[]);
    setLoading(false);
  }, [user.id]);

  useEffect(() => {
    loadAll();
    const channel = supabase
      .channel(`child-realtime-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks' }, (payload) => {
        const created = payload.new as Task;
        loadAll();
        if (created.assigned_to === user.id || created.domain === 'family') {
          setReminderTask(created);
          playAlertChime('task');
          speakReply(`New activity assigned: ${created.title}`);
          toast.push('info', `New activity assigned: ${created.title}`);
          notifications.notify({
            id: `child-task-new-${created.id}`,
            title: `New activity: ${created.title}`,
            detail: created.description || 'Assigned by your parent/admin',
            tone: 'info',
            targetTab: 'activities',
            createdAt: created.created_at,
          });
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks' }, () => loadAll())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'action_requests', filter: `child_id=eq.${user.id}` }, (payload) => {
        const updated = payload.new as ActionRequest;
        loadAll();
        const label = ACTION_OPTIONS.find((o) => o.value === updated.action)?.label ?? updated.action;
        toast.push(updated.status === 'approved' ? 'success' : 'warning', `Parent ${updated.status} your request: ${label}`);
        notifications.notify({
          id: `child-req-${updated.id}-${updated.status}`,
          title: `Request ${updated.status}: ${label}`,
          detail: updated.reason || undefined,
          tone: updated.status === 'approved' ? 'success' : 'warning',
          targetTab: 'requests',
        });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'action_requests', filter: `child_id=eq.${user.id}` }, () => loadAll())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAll, notifications, toast, user.id]);

  const handleNextTab = useCallback(() => {
    const order: NavId[] = ['overview', 'activities', 'requests', 'accessibility'];
    setActive((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  }, []);

  const handlePrevTab = useCallback(() => {
    const order: NavId[] = ['overview', 'activities', 'requests', 'accessibility'];
    setActive((prev) => order[(order.indexOf(prev) - 1 + order.length) % order.length]);
  }, []);

  const handleCloseTab = useCallback(() => {
    setGameOpen(false);
    if (gamePopupRef.current && !gamePopupRef.current.closed) {
      gamePopupRef.current.close();
    }
    gamePopupRef.current = null;
    setActive('overview');
  }, []);

  // Listen for Parent security-code verification & execute real OS/browser partner controls
  useEffect(() => {
    return subscribeRemoteBridge({
      onPairVerify: (req) => ({
        requestId: req.requestId,
        code: req.code,
        valid: req.code === securityCode,
        childId: user.id,
        childName: user.name,
      }),
      onParentCommand: async (payload) => {
        if (payload.securityCode !== securityCode) return;

        if (payload.action === 'CLOSE_GAME_APP') {
          setGameOpen(false);
          if (gamePopupRef.current && !gamePopupRef.current.closed) {
            gamePopupRef.current.close();
          }
          gamePopupRef.current = null;
          const notice = `${payload.parentName} closed the gaming session using Security Code ${securityCode}.`;
          setLastParentNotice(notice);
          playAlertChime('action');
          speakReply('Gaming session closed by your parent.');
          toast.push('warning', notice);
          notifications.notify({
            title: 'Gaming app closed by parent',
            detail: notice,
            tone: 'warning',
            targetTab: 'overview',
          });
          return;
        }

        // Real Windows browser tab, brightness, volume, and folder actions via local_assistant.py or mobile web fallback
        try {
          const result = await executeLocalOrMobileAction(payload.action, payload.folderName, {
            onNextTab: handleNextTab,
            onPrevTab: handlePrevTab,
            onCloseTab: handleCloseTab,
          });
          const notice = `${payload.parentName}: ${result.message}`;
          setLastParentNotice(notice);
          playAlertChime('action');
          toast.push('info', notice);
        } catch (err) {
          if (err instanceof LocalAgentOfflineError) {
            toast.push('warning', `Parent sent ${payload.action} — run "python python-agent\\local_assistant.py" on this device for browser tab, brightness & folder control.`);
          } else {
            toast.push('error', err instanceof Error ? err.message : `Could not execute ${payload.action}`);
          }
        }
      },
    });
  }, [handleCloseTab, handleNextTab, handlePrevTab, notifications, securityCode, toast, user.id, user.name]);

  function openDemoGameTab() {
    const popup = window.open('', 'voxact-child-game', 'width=460,height=420');
    if (popup) {
      popup.document.write(
        '<html><body style="font-family:sans-serif;background:#050814;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0"><h2>VOXACT Child Demo Game</h2><p style="color:#94a3b8">Parent can close this tab remotely by voice using the Security Code.</p></body></html>',
      );
      popup.document.close();
      gamePopupRef.current = popup;
    } else {
      toast.push('info', 'Popup blocked by browser — using the built-in Child Game Zone below.');
    }
    setGameOpen(true);
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      await createActionRequest(user, action, reason);
      setReason('');
      toast.push('success', 'Request sent to your parent.');
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not send the request.');
    } finally {
      setSending(false);
    }
  }

  async function requestVolumeAccess() {
    setSending(true);
    try {
      await createActionRequest(user, 'device_unmute', 'Requesting permission to use voice volume controls');
      toast.push('success', 'Volume control permission request sent to your parent.');
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not send the request.');
    } finally {
      setSending(false);
    }
  }

  async function handleTaskStatus(task: Task, status: TaskStatus) {
    try {
      await updateTaskStatus(task.id, status, user.name, task.title);
      toast.push('success', `Activity marked ${status.replace('_', ' ')}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not update the activity.');
    }
  }

  const pending = requests.filter((r) => r.status === 'pending').length;
  const pendingActivities = tasks.filter((t) => t.status !== 'completed').length;
  const latestVolumePermission = requests.find((r) => r.action === 'device_unmute');
  const volumeEnabledByParent = latestVolumePermission?.status === 'approved';
  const volumeRequestPending = latestVolumePermission?.status === 'pending';

  const handleJarvisChild = useCallback(
    async (prediction: JarvisPrediction) => {
      if ((prediction.intent === 'volume_up' || prediction.intent === 'volume_down') && !volumeEnabledByParent) {
        toast.push('warning', 'Volume control requires parent approval first. Click "Ask Parent" below.');
        return;
      }
      const actionMap: Partial<Record<JarvisPrediction['intent'], AccessibilityAction>> = {
        volume_up: 'VOLUME_UP',
        volume_down: 'VOLUME_DOWN',
        brightness_up: 'BRIGHTNESS_UP',
        brightness_down: 'BRIGHTNESS_DOWN',
        next_tab: 'NEXT_TAB',
        prev_tab: 'PREV_TAB',
        close_tab: 'CLOSE_TAB',
        create_folder: 'CREATE_FOLDER',
      };
      const act = actionMap[prediction.intent];
      if (!act) return;
      try {
        const res = await executeLocalOrMobileAction(act, prediction.folderName, {
          onNextTab: handleNextTab,
          onPrevTab: handlePrevTab,
          onCloseTab: handleCloseTab,
        });
        playAlertChime('action');
        toast.push('success', res.message);
      } catch (err) {
        if (err instanceof LocalAgentOfflineError && (act === 'VOLUME_UP' || act === 'VOLUME_DOWN')) {
          await sendVolumeCommand(user, act, DEFAULT_DEVICE_ID);
          toast.push('info', prediction.reply);
        } else {
          toast.push('warning', err instanceof Error ? err.message : 'Run local_assistant.py on this device for OS control.');
        }
      }
    },
    [handleCloseTab, handleNextTab, handlePrevTab, toast, user, volumeEnabledByParent],
  );

  const navItems: NavItem<NavId>[] = useMemo(
    () => [
      { id: 'overview', label: copy.overview, icon: LayoutDashboard },
      { id: 'activities', label: copy.activities, icon: ClipboardList, badge: pendingActivities },
      { id: 'requests', label: copy.requests, icon: Send, badge: pending },
      { id: 'accessibility', label: copy.accessibility, icon: Accessibility },
    ],
    [copy, pending, pendingActivities],
  );

  const content = {
    overview: (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={ClipboardList} label="Activities" value={tasks.length} accent="bg-cyan-500/20 text-cyan-300" />
          <StatCard icon={Clock} label="Waiting" value={pending} accent="bg-amber-500/20 text-amber-300" hint="Parent deciding" />
          <StatCard icon={CheckCircle2} label="Approved" value={requests.filter((r) => r.status === 'approved').length} accent="bg-emerald-500/20 text-emerald-300" />
          <StatCard icon={XCircle} label="Denied" value={requests.filter((r) => r.status === 'denied').length} accent="bg-rose-500/20 text-rose-300" />
        </div>

        {/* Login Security Code for Parent Pairing */}
        <SectionCard
          title="Parent Pairing Security Code"
          icon={KeyRound}
          action={
            <button
              type="button"
              onClick={() => setSecurityCode(regenerateChildSecurityCode(user.id))}
              className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
            >
              <RefreshCw size={12} /> New code
            </button>
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-4">
            <div>
              <p className="text-xs text-slate-300">
                Generated once for this login session. Share this code with your Parent so they can pair and manage browser tabs, brightness, volume, folders, and gaming sessions:
              </p>
              {lastParentNotice && (
                <p className="text-xs text-amber-300 mt-2 font-medium">{lastParentNotice}</p>
              )}
            </div>
            <div className="px-5 py-2.5 rounded-xl bg-slate-950 border border-cyan-400/50 font-mono text-2xl font-bold tracking-[0.25em] text-cyan-300">
              {securityCode}
            </div>
          </div>
        </SectionCard>

        <JarvisAssistantCard
          user={user}
          toast={toast}
          title="Jarvis Helper (Kid-Safe Mode)"
          subtitle="Speak in English, Tamil, or Tanglish to control your screen brightness, browser tabs, or study folders safely."
          placeholder='Try: "Too dark, make it brighter", "Create folder Homework", "Next browser tab"'
          examples={['Make screen brighter', 'Next browser tab', 'Create folder Homework']}
          onExecutePrediction={handleJarvisChild}
          onListeningChange={setVoiceListening}
        />

        {/* Child Game & App Zone */}
        <SectionCard
          title="Child Game & App Zone"
          icon={Gamepad2}
          action={
            gameOpen ? (
              <button type="button" className="btn-secondary !py-1.5 !px-3 text-xs" onClick={() => setGameOpen(false)}>
                Close Game
              </button>
            ) : undefined
          }
        >
          {!gameOpen ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400">
                Open a demo gaming session here. When your Parent speaks <strong>“Close game”</strong> on their laptop, this game closes immediately.
              </p>
              <div className="flex gap-2">
                <button type="button" className="btn-primary !py-2 text-xs" onClick={() => setGameOpen(true)}>
                  <Gamepad2 size={14} /> Launch In-App Game
                </button>
                <button type="button" className="btn-secondary !py-2 text-xs" onClick={openDemoGameTab}>
                  <ExternalLink size={14} /> Open Pop-Out Tab
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-5 flex flex-wrap items-center justify-between gap-4 animate-fade-up">
              <div>
                <p className="text-sm font-bold text-white">Space Math Arcade — Running</p>
                <p className="text-xs text-indigo-200/80 mt-0.5">Score: {gameScore} · Parent can close this session remotely by voice.</p>
              </div>
              <button type="button" className="btn-primary !py-2 text-xs" onClick={() => setGameScore((s) => s + 10)}>
                Play (+10 pts)
              </button>
            </div>
          )}
        </SectionCard>

        {volumeEnabledByParent ? (
          <VoiceControlPanel
            user={user}
            toast={toast}
            allowDeviceIdEdit={false}
            onListeningChange={setVoiceListening}
          />
        ) : (
          <SectionCard title="Safe Voice Control" icon={Lock}>
            <div className="rounded-xl border border-white/10 bg-slate-900/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-white">
                  {volumeRequestPending
                    ? 'Waiting for parent approval'
                    : 'Voice volume control needs parent permission'}
                </p>
                <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
                  Once your parent approves “Enable voice volume control”, you can use “Volume up” and “Volume down”.
                </p>
              </div>
              <button
                type="button"
                onClick={requestVolumeAccess}
                disabled={sending || volumeRequestPending}
                className="btn-primary shrink-0"
              >
                {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                {volumeRequestPending ? 'Request Pending' : 'Ask Parent'}
              </button>
            </div>
          </SectionCard>
        )}
      </div>
    ),
    activities: (
      <SectionCard title="My Activities" icon={ClipboardList}>
        {loading ? (
          <EmptyState icon={Loader2} text="Loading…" />
        ) : tasks.length === 0 ? (
          <EmptyState icon={ClipboardList} text="No activities assigned yet." />
        ) : (
          <ul className="space-y-3">
            {tasks.map((t) => (
              <li key={t.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">{t.title}</p>
                  {t.description && <p className="text-sm text-slate-400 mt-1">{t.description}</p>}
                  <p className="text-xs text-slate-500 mt-0.5">assigned {timeAgo(t.created_at)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={t.status} />
                  {t.status === 'pending' && (
                    <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => handleTaskStatus(t, 'in_progress')}>
                      Start
                    </button>
                  )}
                  {t.status !== 'completed' && (
                    <button className="btn-primary !py-1.5 !px-2.5 text-xs" onClick={() => handleTaskStatus(t, 'completed')}>
                      <CheckCircle2 size={13} /> Done
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    ),
    requests: (
      <div className="space-y-6">
        <SectionCard title="Ask Your Parent" icon={Send}>
          <form onSubmit={submitRequest} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">What do you need?</label>
              <select className="input-field" value={action} onChange={(e) => setAction(e.target.value as ActionRequest['action'])}>
                {ACTION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Why? (your parent sees this)</label>
              <textarea
                className="input-field min-h-20"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Finished my homework, want to watch a video"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" className="btn-primary" disabled={sending}>
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Send Request
              </button>
            </div>
          </form>
        </SectionCard>
        <SectionCard title="My Requests" icon={Clock}>
          {requests.length === 0 ? (
            <EmptyState icon={Clock} text="No requests yet." />
          ) : (
            <ul className="space-y-2.5">
              {requests.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3">
                  <div>
                    <p className="text-sm text-white">{ACTION_OPTIONS.find((o) => o.value === r.action)?.label ?? r.action}</p>
                    {r.reason && <p className="text-xs text-slate-400 mt-0.5">“{r.reason}”</p>}
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sent {timeAgo(r.created_at)}
                      {r.decided_at ? ` · decided ${timeAgo(r.decided_at)}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    ),
    accessibility: (
      <AccessibilityControlPanel
        user={user}
        toast={toast}
        onListeningChange={setVoiceListening}
        onNextTab={handleNextTab}
        onPrevTab={handlePrevTab}
        onCloseTab={handleCloseTab}
      />
    ),
  };

  const activeItem = navItems.find((n) => n.id === active);

  return (
    <DashboardLayout
      user={user}
      navItems={navItems}
      activeId={active}
      onNavigate={setActive}
      onSignOut={onSignOut}
      notifications={notifications}
      voiceListening={voiceListening}
    >
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold text-white">{activeItem?.label}</h1>
        <p className="text-sm text-slate-400 mt-0.5">{copy.tagline}</p>
      </div>
      {content[active]}
      <TaskReminderModal
        task={reminderTask}
        onStart={(t) => handleTaskStatus(t, 'in_progress')}
        onComplete={(t) => handleTaskStatus(t, 'completed')}
        onDismiss={() => setReminderTask(null)}
      />
      <ToastStack toasts={toasts} dismiss={toast.dismiss} />
      <div className="h-10" />
    </DashboardLayout>
  );
}
