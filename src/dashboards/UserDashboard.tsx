import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, ClipboardList, Siren, FileWarning, Mic,
  Loader2, CheckCircle2, Send, ListChecks, Clock, Droplets, Accessibility,
} from 'lucide-react';
import type {
  AppUser,
  Domain,
  EmergencyAlert,
  IssueCategory,
  IssueReport,
  IssueSeverity,
  Task,
  TaskStatus,
} from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/activity';
import { raiseEmergencyAlert, reportIssue, sendVolumeCommand, updateTaskStatus } from '@/lib/actions';
import type { JarvisPrediction } from '@/lib/aiPredictor';
import type { AccessibilityAction } from '@/lib/commands';
import { useLanguage } from '@/lib/languageStore';
import {
  LocalAgentOfflineError,
  executeLocalOrMobileAction,
  playAlertChime,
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

type NavId = 'overview' | 'tasks' | 'voice' | 'reports' | 'accessibility';

const EMERGENCY_PRESETS = [
  'Need water — patient service request',
  'Medical emergency',
  'Equipment injury',
  'Fire or smoke hazard',
  'Need immediate assistance',
];

export function UserDashboard({ user, onSignOut }: { user: AppUser; onSignOut: () => void }) {
  const [active, setActive] = useState<NavId>('overview');
  const { toasts, toast } = useToasts();
  const notifications = useNotifications();
  const { copy } = useLanguage();
  const [voiceListening, setVoiceListening] = useState(false);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [myAlerts, setMyAlerts] = useState<EmergencyAlert[]>([]);
  const [myReports, setMyReports] = useState<IssueReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [taskFilter, setTaskFilter] = useState<'all' | TaskStatus>('all');
  const [reminderTask, setReminderTask] = useState<Task | null>(null);

  const [sosLocation, setSosLocation] = useState('');
  const [sosMessage, setSosMessage] = useState('Emergency help requested');
  const [sosSending, setSosSending] = useState(false);

  const [category, setCategory] = useState<IssueCategory>('machine_failure');
  const [severity, setSeverity] = useState<IssueSeverity>('medium');
  const [domain, setDomain] = useState<Domain>(user.domain);
  const [description, setDescription] = useState('');
  const [reportSending, setReportSending] = useState(false);

  const loadAll = useCallback(async () => {
    const [t, a, r] = await Promise.all([
      supabase.from('tasks').select('*').eq('assigned_to', user.id).order('created_at', { ascending: false }),
      supabase.from('emergency_alerts').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(15),
      supabase.from('issue_reports').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(15),
    ]);
    if (!t.error && t.data) setTasks(t.data as Task[]);
    if (!a.error && a.data) setMyAlerts(a.data as EmergencyAlert[]);
    if (!r.error && r.data) setMyReports(r.data as IssueReport[]);
    setLoading(false);
  }, [user.id]);

  useEffect(() => {
    loadAll();
    const channel = supabase
      .channel(`user-realtime-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks', filter: `assigned_to=eq.${user.id}` }, (payload) => {
        const created = payload.new as Task;
        loadAll();
        setReminderTask(created);
        playAlertChime('task');
        speakReply(`New task assigned: ${created.title}`);
        toast.push('info', `New task assigned: ${created.title}`);
        notifications.notify({
          id: `user-task-new-${created.id}`,
          title: `New task assigned: ${created.title}`,
          detail: created.description || `Domain: ${created.domain}`,
          tone: 'info',
          targetTab: 'tasks',
          createdAt: created.created_at,
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `assigned_to=eq.${user.id}` }, () => loadAll())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'emergency_alerts', filter: `user_id=eq.${user.id}` }, (payload) => {
        const updated = payload.new as EmergencyAlert;
        loadAll();
        toast.push('success', `Your emergency alert was ${updated.status}.`);
        notifications.notify({
          id: `user-alert-${updated.id}-${updated.status}`,
          title: `SOS Alert ${updated.status}`,
          detail: `${updated.message} (${updated.location})`,
          tone: updated.status === 'resolved' ? 'success' : 'warning',
          targetTab: 'overview',
        });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'emergency_alerts', filter: `user_id=eq.${user.id}` }, () => loadAll())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'issue_reports', filter: `user_id=eq.${user.id}` }, (payload) => {
        const updated = payload.new as IssueReport;
        loadAll();
        toast.push('info', `Issue report marked ${updated.status}.`);
        notifications.notify({
          id: `user-report-${updated.id}-${updated.status}`,
          title: `Issue report ${updated.status}`,
          detail: updated.description,
          tone: updated.status === 'resolved' ? 'success' : 'info',
          targetTab: 'reports',
        });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'issue_reports', filter: `user_id=eq.${user.id}` }, () => loadAll())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAll, notifications, toast, user.id]);

  const handleNextTab = useCallback(() => {
    const order: NavId[] = ['overview', 'tasks', 'voice', 'reports', 'accessibility'];
    setActive((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  }, []);

  const handlePrevTab = useCallback(() => {
    const order: NavId[] = ['overview', 'tasks', 'voice', 'reports', 'accessibility'];
    setActive((prev) => order[(order.indexOf(prev) - 1 + order.length) % order.length]);
  }, []);

  const handleCloseTab = useCallback(() => {
    setReminderTask(null);
    setActive('overview');
  }, []);

  // Listen for cross-laptop Admin actions (browser tabs, brightness, volume, folder, or web reminders)
  useEffect(() => {
    return subscribeRemoteBridge({
      onAdminWebAction: async (payload) => {
        if (payload.action === 'REMINDER_PING') {
          playAlertChime('task');
          toast.push('warning', `Reminder from ${payload.adminName}: please check your assigned tasks.`);
          notifications.notify({
            title: `Reminder from ${payload.adminName}`,
            detail: payload.detail ?? 'Please check your assigned tasks.',
            tone: 'warning',
            targetTab: 'tasks',
          });
          return;
        }

        try {
          const result = await executeLocalOrMobileAction(payload.action, payload.folderName, {
            onNextTab: handleNextTab,
            onPrevTab: handlePrevTab,
            onCloseTab: handleCloseTab,
          });
          playAlertChime('action');
          toast.push('info', `${payload.adminName}: ${result.message}`);
        } catch (err) {
          if (err instanceof LocalAgentOfflineError) {
            toast.push('warning', `Partner action ${payload.action} received — run "python python-agent\\local_assistant.py" on this device for OS/browser control.`);
          } else {
            toast.push('error', err instanceof Error ? err.message : `Could not execute ${payload.action}`);
          }
        }
      },
    });
  }, [handleCloseTab, handleNextTab, handlePrevTab, notifications, toast]);

  async function handleSos(e: React.FormEvent) {
    e.preventDefault();
    setSosSending(true);
    try {
      await raiseEmergencyAlert(user, sosLocation, sosMessage);
      setSosLocation('');
      toast.push('warning', 'Alert sent. The admin has been notified immediately.');
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not send the alert.');
    } finally {
      setSosSending(false);
    }
  }

  async function handleQuickWaterRequest() {
    setSosSending(true);
    try {
      await raiseEmergencyAlert(
        user,
        sosLocation.trim() || 'Patient Bedside / Ward',
        'Patient requested water & bedside assistance',
      );
      toast.push('warning', 'Water request alert sent to the Admin laptop immediately.');
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not send the water request.');
    } finally {
      setSosSending(false);
    }
  }

  async function handleReport(e: React.FormEvent) {
    e.preventDefault();
    setReportSending(true);
    try {
      await reportIssue(user, { category, domain, description, severity });
      setDescription('');
      toast.push('success', 'Issue report submitted.');
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not submit the report.');
    } finally {
      setReportSending(false);
    }
  }

  async function handleTaskStatus(task: Task, status: TaskStatus) {
    try {
      await updateTaskStatus(task.id, status, user.name, task.title);
      toast.push('success', `Task marked ${status.replace('_', ' ')}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not update the task.');
    }
  }

  const handleJarvisUser = useCallback(
    async (prediction: JarvisPrediction, rawText: string) => {
      if (prediction.intent === 'help') {
        await raiseEmergencyAlert(user, sosLocation || 'Voice command — current location', rawText);
        toast.push('warning', prediction.reply);
        loadAll();
        return;
      }
      if (prediction.intent === 'need_water') {
        await raiseEmergencyAlert(user, sosLocation || 'Patient bedside / current location', `Service request: ${rawText}`);
        toast.push('warning', prediction.reply);
        loadAll();
        return;
      }
      if (prediction.intent === 'machine_failure') {
        await reportIssue(user, {
          category: 'machine_failure',
          domain: user.domain === 'construction' ? 'construction' : 'industry',
          description: `Machine failure reported via Jarvis AI: "${rawText}"`,
          severity: 'high',
        });
        toast.push('success', prediction.reply);
        loadAll();
        return;
      }
      if (prediction.intent === 'construction_hazard') {
        await reportIssue(user, {
          category: 'safety_hazard',
          domain: 'construction',
          description: `Workplace hazard reported via Jarvis AI: "${rawText}"`,
          severity: 'high',
        });
        toast.push('success', prediction.reply);
        loadAll();
        return;
      }

      const localMap: Partial<Record<JarvisPrediction['intent'], AccessibilityAction>> = {
        volume_up: 'VOLUME_UP',
        volume_down: 'VOLUME_DOWN',
        brightness_up: 'BRIGHTNESS_UP',
        brightness_down: 'BRIGHTNESS_DOWN',
        next_tab: 'NEXT_TAB',
        prev_tab: 'PREV_TAB',
        close_tab: 'CLOSE_TAB',
        create_folder: 'CREATE_FOLDER',
      };
      const localAction = localMap[prediction.intent];
      if (!localAction) return;

      try {
        const res = await executeLocalOrMobileAction(localAction, prediction.folderName, {
          onNextTab: handleNextTab,
          onPrevTab: handlePrevTab,
          onCloseTab: handleCloseTab,
        });
        playAlertChime('action');
        toast.push('success', res.message);
      } catch (err) {
        if (err instanceof LocalAgentOfflineError && (localAction === 'VOLUME_UP' || localAction === 'VOLUME_DOWN')) {
          await sendVolumeCommand(user, localAction, DEFAULT_DEVICE_ID);
          toast.push('info', prediction.reply);
        } else {
          toast.push('warning', err instanceof Error ? err.message : 'Start local_assistant.py for OS control.');
        }
      }
    },
    [handleCloseTab, handleNextTab, handlePrevTab, loadAll, sosLocation, toast, user],
  );

  const pendingCount = tasks.filter((t) => t.status !== 'completed').length;
  const completedCount = tasks.length - pendingCount;
  const activeAlertsCount = myAlerts.filter((a) => a.status !== 'resolved').length;

  const navItems: NavItem<NavId>[] = useMemo(
    () => [
      { id: 'overview', label: copy.overview, icon: LayoutDashboard },
      { id: 'tasks', label: copy.tasks, icon: ClipboardList, badge: pendingCount },
      { id: 'voice', label: copy.voiceControl, icon: Mic },
      { id: 'reports', label: copy.reports, icon: FileWarning },
      { id: 'accessibility', label: copy.accessibility, icon: Accessibility },
    ],
    [copy, pendingCount],
  );

  const filteredTasks = useMemo(
    () => tasks.filter((t) => taskFilter === 'all' || t.status === taskFilter),
    [taskFilter, tasks],
  );

  const content = {
    overview: (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={ListChecks} label="My Tasks" value={tasks.length} accent="bg-cyan-500/20 text-cyan-300" />
          <StatCard icon={Clock} label="Pending" value={pendingCount} accent="bg-amber-500/20 text-amber-300" />
          <StatCard icon={CheckCircle2} label="Completed" value={completedCount} accent="bg-emerald-500/20 text-emerald-300" />
          <StatCard icon={Siren} label="Active Alerts" value={activeAlertsCount} accent="bg-rose-500/20 text-rose-300" hint="SOS available 24/7" />
        </div>

        <JarvisAssistantCard
          user={user}
          toast={toast}
          title="VOX PILOT — Field & Bedside Voice AI"
          subtitle="Speak naturally in English, Tamil, or Tanglish for water, SOS, machine/hazard reports, or controlling your laptop."
          placeholder='e.g. "I am thirsty, bring water", "It is too dark", "Machine odanjuduchu", "Next browser tab"'
          examples={['Need water please', 'Too dark, increase brightness', 'Machine broken in line 2', 'Create folder Field_Logs']}
          onExecutePrediction={handleJarvisUser}
          onListeningChange={setVoiceListening}
        />

        <SectionCard title="Quick Emergency & Patient Service (SOS)" icon={Siren}>
          <form onSubmit={handleSos} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                className="input-field"
                value={sosLocation}
                onChange={(e) => setSosLocation(e.target.value)}
                placeholder="Your location (e.g. Ward 3, Assembly line 2, Site B)"
              />
              <input
                className="input-field"
                value={sosMessage}
                onChange={(e) => setSosMessage(e.target.value)}
                placeholder="Emergency or assistance details"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {EMERGENCY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSosMessage(preset)}
                    className={`text-xs rounded-full px-2.5 py-1 border transition-colors ${
                      sosMessage === preset
                        ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                        : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleQuickWaterRequest}
                  className="btn-secondary !px-4"
                  disabled={sosSending}
                >
                  <Droplets size={16} className="text-cyan-400" /> Need Water
                </button>
                <button type="submit" className="btn-danger !px-6" disabled={sosSending}>
                  {sosSending ? <Loader2 size={16} className="animate-spin" /> : <Siren size={16} />}
                  Send SOS
                </button>
              </div>
            </div>
          </form>
          <p className="text-xs text-slate-500 mt-2">
            The admin laptop is alerted immediately with a chime and updates below as soon as your alert is acknowledged or resolved.
          </p>
        </SectionCard>

        <div className="grid lg:grid-cols-2 gap-6">
          <SectionCard
            title="My Assigned Tasks"
            icon={ClipboardList}
            action={<button onClick={() => setActive('tasks')} className="text-xs text-cyan-400 hover:text-cyan-300">Open tasks</button>}
          >
            {tasks.length === 0 ? (
              <EmptyState icon={ClipboardList} text="No tasks assigned yet." />
            ) : (
              <ul className="space-y-2.5">
                {tasks.slice(0, 4).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{t.title}</p>
                      <p className="text-xs text-slate-500">{t.domain} · {timeAgo(t.created_at)}</p>
                    </div>
                    <StatusBadge status={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="My Emergency Alerts" icon={Siren}>
            {myAlerts.length === 0 ? (
              <EmptyState icon={CheckCircle2} text="No emergency alerts sent." />
            ) : (
              <ul className="space-y-2.5">
                {myAlerts.slice(0, 4).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{a.message}</p>
                      <p className="text-xs text-slate-500 truncate">{a.location} · {timeAgo(a.created_at)}</p>
                    </div>
                    <StatusBadge status={a.status} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    ),
    tasks: (
      <SectionCard
        title="My Assigned Tasks"
        icon={ClipboardList}
        action={
          <select
            className="input-field !w-auto !py-1.5 !px-2.5 text-xs"
            value={taskFilter}
            onChange={(e) => setTaskFilter(e.target.value as 'all' | TaskStatus)}
          >
            <option value="all">All</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        }
      >
        {loading ? (
          <EmptyState icon={Loader2} text="Loading tasks…" />
        ) : filteredTasks.length === 0 ? (
          <EmptyState icon={ClipboardList} text={tasks.length === 0 ? 'No tasks assigned yet. Your admin can assign tasks to you.' : 'No tasks match this filter.'} />
        ) : (
          <ul className="space-y-3">
            {filteredTasks.map((task) => (
              <li key={task.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">{task.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{task.domain} · assigned {timeAgo(task.created_at)}</p>
                    {task.description && <p className="text-sm text-slate-400 mt-1.5">{task.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={task.status} />
                    {task.status === 'pending' && (
                      <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => handleTaskStatus(task, 'in_progress')}>
                        Start
                      </button>
                    )}
                    {task.status !== 'completed' && (
                      <button className="btn-primary !py-1.5 !px-2.5 text-xs" onClick={() => handleTaskStatus(task, 'completed')}>
                        <CheckCircle2 size={13} /> Mark Done
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    ),
    voice: (
      <VoiceControlPanel
        user={user}
        toast={toast}
        onListeningChange={setVoiceListening}
        onActionSuccess={loadAll}
        onNextTab={handleNextTab}
        onPrevTab={handlePrevTab}
        onCloseTab={handleCloseTab}
      />
    ),
    reports: (
      <div className="space-y-6">
        <SectionCard title="Report an Issue" icon={FileWarning}>
          <form onSubmit={handleReport} className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Category</label>
              <select className="input-field" value={category} onChange={(e) => setCategory(e.target.value as IssueCategory)}>
                <option value="machine_failure">Machine failure</option>
                <option value="safety_hazard">Safety hazard</option>
                <option value="accident">Accident</option>
                <option value="equipment">Equipment issue</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Domain</label>
              <select className="input-field" value={domain} onChange={(e) => setDomain(e.target.value as Domain)}>
                <option value="industry">Industry</option>
                <option value="construction">Construction</option>
                <option value="hospital">Hospital</option>
                <option value="family">Family</option>
                <option value="personal">Personal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Severity</label>
              <select className="input-field" value={severity} onChange={(e) => setSeverity(e.target.value as IssueSeverity)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-400 mb-1">What happened?</label>
              <textarea
                className="input-field min-h-24"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the machine failure, hazard or accident…"
                required
              />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <button type="submit" className="btn-primary" disabled={reportSending}>
                {reportSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Submit Report
              </button>
            </div>
          </form>
        </SectionCard>

        <SectionCard title="My Submitted Reports" icon={ClipboardList}>
          {myReports.length === 0 ? (
            <EmptyState icon={FileWarning} text="No issue reports submitted yet." />
          ) : (
            <ul className="space-y-3">
              {myReports.map((r) => (
                <li key={r.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-semibold text-white capitalize">{r.category.replace('_', ' ')}</span>
                        <StatusBadge status={r.severity} />
                        <span className="text-xs text-slate-500">{r.domain}</span>
                      </div>
                      <p className="text-sm text-slate-300">{r.description}</p>
                      <p className="text-xs text-slate-500 mt-1">{timeAgo(r.created_at)}</p>
                    </div>
                    <StatusBadge status={r.status} />
                  </div>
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
    </DashboardLayout>
  );
}
