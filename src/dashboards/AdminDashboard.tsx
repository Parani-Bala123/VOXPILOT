import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, ClipboardList, Siren, FileWarning, Activity, Loader2,
  Users, ListChecks, Clock, AlertTriangle, Plus, RefreshCw, CheckCircle2, Eye,
  Search, RotateCcw, Accessibility, Layers, Mic, MicOff, Send, Volume2, VolumeX,
  ArrowRight, ArrowLeft, XSquare, Sun, Moon, Volume1, FolderPlus, BellRing,
} from 'lucide-react';
import type {
  ActionRequest,
  ActivityEntry,
  AlertStatus,
  AppUser,
  Domain,
  EmergencyAlert,
  IssueReport,
  IssueStatus,
  Task,
  TaskStatus,
} from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { logActivity, timeAgo } from '@/lib/activity';
import { createTask, updateAlertStatus, updateIssueStatus, updateTaskStatus } from '@/lib/actions';
import { parseAdminVoiceCommand, sanitizeFolderName } from '@/lib/commands';
import { useLanguage } from '@/lib/languageStore';
import { playAlertChime, sendAdminWebAction } from '@/lib/remoteBridge';
import type { AdminWebActionPayload } from '@/lib/remoteBridge';
import { speakReply, speechSupported, useVoice } from '@/lib/useVoice';
import { StatCard, SectionCard, EmptyState } from '@/components/Cards';
import { StatusBadge } from '@/components/Badge';
import { DashboardLayout } from '@/components/DashboardLayout';
import type { NavItem } from '@/components/DashboardLayout';
import { ToastStack } from '@/components/Toast';
import { useToasts } from '@/lib/toast';
import { useNotifications } from '@/lib/notifications';
import { AccessibilityControlPanel } from '@/components/AccessibilityControlPanel';
import { WorkflowOverview } from '@/components/WorkflowOverview';

type TaskWithUser = Task & { assignee?: { name: string } | null };
type NavId = 'overview' | 'tasks' | 'alerts' | 'reports' | 'activity' | 'accessibility' | 'workflow';

export function AdminDashboard({ user, onSignOut }: { user: AppUser; onSignOut: () => void }) {
  const [active, setActive] = useState<NavId>('overview');
  const { toasts, toast } = useToasts();
  const notifications = useNotifications();
  const { speechLang, copy } = useLanguage();
  const initialSeededRef = useRef(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [audibleAlerts, setAudibleAlerts] = useState(true);
  const [adminVoiceInput, setAdminVoiceInput] = useState('');
  const [partnerFolderName, setPartnerFolderName] = useState('Admin_Shared');

  const [tasks, setTasks] = useState<TaskWithUser[]>([]);
  const [alerts, setAlerts] = useState<EmergencyAlert[]>([]);
  const [reports, setReports] = useState<IssueReport[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);

  const [showTaskForm, setShowTaskForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskDomain, setTaskDomain] = useState<Domain>('hospital');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [creating, setCreating] = useState(false);

  const [taskStatusFilter, setTaskStatusFilter] = useState<'all' | TaskStatus>('all');
  const [taskDomainFilter, setTaskDomainFilter] = useState<'all' | Domain>('all');
  const [taskQuery, setTaskQuery] = useState('');
  const [alertFilter, setAlertFilter] = useState<'all' | AlertStatus>('all');
  const [reportFilter, setReportFilter] = useState<'all' | IssueStatus>('all');

  const assignableUsers = useMemo(
    () => allUsers.filter((u) => u.role === 'user' || u.role === 'child'),
    [allUsers],
  );

  const loadAll = useCallback(async () => {
    const [t, a, r, act, u] = await Promise.all([
      supabase.from('tasks').select('*, assignee:app_users!tasks_assigned_to_fkey(name)').order('created_at', { ascending: false }).limit(50),
      supabase.from('emergency_alerts').select('*').order('created_at', { ascending: false }).limit(30),
      supabase.from('issue_reports').select('*').order('created_at', { ascending: false }).limit(30),
      supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(25),
      supabase.from('app_users').select('*').order('name'),
    ]);
    if (t.data) setTasks(t.data as TaskWithUser[]);
    if (a.data) {
      const alertList = a.data as EmergencyAlert[];
      setAlerts(alertList);
      if (!initialSeededRef.current) {
        for (const alert of alertList.filter((item) => item.status === 'active').slice(0, 3)) {
          notifications.notify({
            id: `init-alert-${alert.id}`,
            title: `Active SOS from ${alert.user_name}`,
            detail: `${alert.message} (${alert.location})`,
            tone: 'danger',
            targetTab: 'alerts',
            createdAt: alert.created_at,
          });
        }
      }
    }
    if (r.data) {
      const reportList = r.data as IssueReport[];
      setReports(reportList);
      if (!initialSeededRef.current) {
        for (const rep of reportList.filter((item) => item.status === 'open').slice(0, 2)) {
          notifications.notify({
            id: `init-report-${rep.id}`,
            title: `Open ${rep.category.replace('_', ' ')} report`,
            detail: `${rep.user_name}: ${rep.description}`,
            tone: 'warning',
            targetTab: 'reports',
            createdAt: rep.created_at,
          });
        }
      }
    }
    if (act.data) setActivity(act.data as ActivityEntry[]);
    if (u.data) {
      const list = u.data as AppUser[];
      setAllUsers(list);
      const assignable = list.filter((item) => item.role === 'user' || item.role === 'child');
      setTaskAssignee((prev) => (prev && assignable.some((w) => w.id === prev) ? prev : assignable[0]?.id ?? ''));
    }
    initialSeededRef.current = true;
    setLoading(false);
  }, [notifications]);

  useEffect(() => {
    loadAll();
    const channel = supabase
      .channel('admin-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'emergency_alerts' }, (payload) => {
        const alert = payload.new as EmergencyAlert;
        loadAll();
        if (audibleAlerts) {
          playAlertChime('emergency');
          speakReply(`Alert from ${alert.user_name}: ${alert.message}`);
        }
        toast.push('warning', `Emergency alert from ${alert.user_name}: ${alert.message}`);
        notifications.notify({
          id: `rt-alert-${alert.id}`,
          title: `SOS Alert: ${alert.user_name}`,
          detail: `${alert.message} · ${alert.location}`,
          tone: 'danger',
          targetTab: 'alerts',
          createdAt: alert.created_at,
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'emergency_alerts' }, () => loadAll())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'issue_reports' }, (payload) => {
        const rep = payload.new as IssueReport;
        loadAll();
        if (audibleAlerts) playAlertChime('emergency');
        toast.push('info', `New ${rep.severity} issue report from ${rep.user_name}`);
        notifications.notify({
          id: `rt-report-${rep.id}`,
          title: `New Issue: ${rep.category.replace('_', ' ')}`,
          detail: `${rep.user_name} — ${rep.description}`,
          tone: rep.severity === 'critical' || rep.severity === 'high' ? 'danger' : 'warning',
          targetTab: 'reports',
          createdAt: rep.created_at,
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'issue_reports' }, () => loadAll())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks' }, () => loadAll())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks' }, (payload) => {
        const updated = payload.new as Task;
        loadAll();
        if (updated.status === 'completed') {
          toast.push('success', `Task completed: ${updated.title}`);
          notifications.notify({
            id: `rt-task-${updated.id}-${updated.completed_at ?? Date.now()}`,
            title: `Task completed: ${updated.title}`,
            detail: `Domain: ${updated.domain}`,
            tone: 'success',
            targetTab: 'tasks',
          });
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'action_requests' }, (payload) => {
        const req = payload.new as ActionRequest;
        notifications.notify({
          id: `rt-action-${req.id}`,
          title: `Child permission request from ${req.child_name}`,
          detail: req.action.replace(/_/g, ' '),
          tone: 'info',
          targetTab: 'activity',
          createdAt: req.created_at,
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_log' }, () => loadAll())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [audibleAlerts, loadAll, notifications, toast]);

  const sendPartnerAction = useCallback(
    async (action: AdminWebActionPayload['action'], folderName?: string, label?: string) => {
      try {
        await sendAdminWebAction({
          action,
          folderName,
          adminName: user.name,
          detail: label ?? action,
          sentAt: new Date().toISOString(),
        });
        await logActivity(user.name, `Partner control: ${action}`, folderName ?? '');
        toast.push('info', `Sent ${action.replace(/_/g, ' ').toLowerCase()} to user device.`);
      } catch (err) {
        toast.push('error', err instanceof Error ? err.message : 'Partner action failed.');
      }
    },
    [toast, user.name],
  );

  const executeAdminVoice = useCallback(
    async (text: string) => {
      const parsed = parseAdminVoiceCommand(text);
      if (!parsed.valid || !parsed.command) {
        toast.push('error', parsed.reply);
        return;
      }
      try {
        if (parsed.command.kind === 'ASSIGN_TASK') {
          const target = assignableUsers.find((u) => u.role === 'user') ?? assignableUsers[0];
          if (!target) {
            toast.push('error', 'No user account available for task assignment.');
            return;
          }
          await createTask(user, {
            title: parsed.command.title,
            description: 'Assigned by Admin via voice command.',
            domain: taskDomain,
            assignedTo: target.id,
            assigneeName: target.name,
          });
          toast.push('success', parsed.reply);
          loadAll();
        } else {
          await sendPartnerAction(parsed.command.action, parsed.command.folderName, parsed.label);
        }
      } catch (err) {
        toast.push('error', err instanceof Error ? err.message : 'Admin voice action failed.');
      }
    },
    [assignableUsers, loadAll, sendPartnerAction, taskDomain, toast, user],
  );

  const adminVoice = useVoice({ lang: speechLang, continuous: false, onFinalTranscript: executeAdminVoice });

  const stats = useMemo(() => {
    const activeAlerts = alerts.filter((a) => a.status === 'active').length;
    const openReports = reports.filter((r) => r.status !== 'resolved').length;
    const pendingTasks = tasks.filter((t) => t.status !== 'completed').length;
    return {
      totalUsers: allUsers.length,
      totalTasks: tasks.length,
      pendingTasks,
      activeAlerts,
      openReports,
    };
  }, [tasks, alerts, reports, allUsers]);

  const navItems: NavItem<NavId>[] = useMemo(
    () => [
      { id: 'overview', label: copy.overview, icon: LayoutDashboard },
      { id: 'tasks', label: copy.tasks, icon: ClipboardList, badge: stats.pendingTasks },
      { id: 'alerts', label: copy.alerts, icon: Siren, badge: stats.activeAlerts },
      { id: 'reports', label: copy.reports, icon: FileWarning, badge: stats.openReports },
      { id: 'activity', label: copy.activity, icon: Activity },
      { id: 'accessibility', label: copy.accessibility, icon: Accessibility },
      { id: 'workflow', label: copy.workflow, icon: Layers },
    ],
    [copy, stats.activeAlerts, stats.openReports, stats.pendingTasks],
  );

  const filteredTasks = useMemo(() => {
    const q = taskQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (taskStatusFilter !== 'all' && t.status !== taskStatusFilter) return false;
      if (taskDomainFilter !== 'all' && t.domain !== taskDomainFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q) &&
        !(t.assignee?.name ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [taskDomainFilter, taskQuery, taskStatusFilter, tasks]);

  const filteredAlerts = useMemo(
    () => alerts.filter((a) => alertFilter === 'all' || a.status === alertFilter),
    [alertFilter, alerts],
  );

  const filteredReports = useMemo(
    () => reports.filter((r) => reportFilter === 'all' || r.status === reportFilter),
    [reportFilter, reports],
  );

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskAssignee) {
      toast.push('error', 'Select a user to assign the task to.');
      return;
    }
    setCreating(true);
    try {
      const assigneeName = assignableUsers.find((w) => w.id === taskAssignee)?.name;
      await createTask(user, {
        title: taskTitle,
        description: taskDesc,
        domain: taskDomain,
        assignedTo: taskAssignee,
        assigneeName,
      });
      setTaskTitle('');
      setTaskDesc('');
      setShowTaskForm(false);
      toast.push('success', `Task assigned to ${assigneeName ?? 'user'}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not create the task.');
    } finally {
      setCreating(false);
    }
  }

  async function handleAlertAction(alert: EmergencyAlert, status: 'acknowledged' | 'resolved') {
    try {
      await updateAlertStatus(alert.id, status, user.name, alert.user_name);
      toast.push('success', `Alert ${status}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not update the alert.');
    }
  }

  async function handleIssueStatus(issue: IssueReport, status: IssueReport['status']) {
    try {
      await updateIssueStatus(issue.id, status, user.name, issue.category.replace('_', ' '));
      toast.push('success', `Report marked ${status}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not update the report.');
    }
  }

  async function handleTaskStatus(task: Task, status: Task['status']) {
    try {
      await updateTaskStatus(task.id, status, user.name, task.title);
      toast.push('success', `Task marked ${status.replace('_', ' ')}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not update the task.');
    }
  }

  const latestActiveAlert = alerts.find((a) => a.status === 'active');

  const content = {
    overview: (
      <div className="space-y-6">
        {latestActiveAlert && (
          <div className="rounded-2xl border-2 border-rose-500/70 bg-rose-500/15 p-4 flex flex-wrap items-center justify-between gap-3 animate-fade-up">
            <div className="flex items-start gap-3">
              <Siren size={22} className="text-rose-400 mt-0.5 shrink-0 animate-pulse" />
              <div>
                <p className="text-sm font-bold text-white">
                  Live Alert from {latestActiveAlert.user_name}: {latestActiveAlert.message}
                </p>
                <p className="text-xs text-rose-200/80 mt-0.5">
                  Location: {latestActiveAlert.location} · {timeAgo(latestActiveAlert.created_at)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button className="btn-secondary !py-1.5 !px-3 text-xs" onClick={() => handleAlertAction(latestActiveAlert, 'acknowledged')}>
                Acknowledge
              </button>
              <button className="btn-primary !py-1.5 !px-3 text-xs" onClick={() => handleAlertAction(latestActiveAlert, 'resolved')}>
                Resolve
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={Users} label="Total Users" value={stats.totalUsers} accent="bg-cyan-500/20 text-cyan-300" hint="Active demo accounts" />
          <StatCard icon={ListChecks} label="Assigned Tasks" value={stats.totalTasks} accent="bg-indigo-500/20 text-indigo-300" hint="All time" />
          <StatCard icon={Clock} label="Pending Tasks" value={stats.pendingTasks} accent="bg-amber-500/20 text-amber-300" hint="Not yet completed" />
          <StatCard icon={AlertTriangle} label="Active Alerts" value={stats.activeAlerts} accent="bg-rose-500/20 text-rose-300" hint="Awaiting response" />
        </div>

        {/* Admin Multilingual Voice Dispatch & Partner Device Control */}
        <SectionCard
          title="Admin Multilingual Voice & Partner Device Control"
          icon={Mic}
          action={
            <button
              type="button"
              onClick={() => setAudibleAlerts((v) => !v)}
              className="text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1"
            >
              {audibleAlerts ? <Volume2 size={13} className="text-emerald-400" /> : <VolumeX size={13} />}
              {audibleAlerts ? 'Alert chime on' : 'Alert chime muted'}
            </button>
          }
        >
          <p className="text-xs text-slate-400 mb-3">
            Speak in English, Tamil, or Tanglish. Tasks trigger a web-only reminder pop-up on the User laptop; browser/brightness/volume/folder actions execute on the Partner device.
          </p>
          <div className="flex flex-wrap gap-2 mb-4">
            <button
              type="button"
              onClick={adminVoice.listening ? adminVoice.stop : adminVoice.start}
              disabled={!speechSupported()}
              className={adminVoice.listening ? 'btn-danger' : 'btn-primary'}
            >
              {adminVoice.listening ? <MicOff size={15} /> : <Mic size={15} />}
              {adminVoice.listening ? 'Stop Mic' : 'Speak Command'}
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!adminVoiceInput.trim()) return;
                const cmd = adminVoiceInput;
                setAdminVoiceInput('');
                executeAdminVoice(cmd);
              }}
              className="flex-1 min-w-[220px] flex gap-2"
            >
              <input
                className="input-field flex-1"
                value={adminVoiceInput}
                onChange={(e) => setAdminVoiceInput(e.target.value)}
                placeholder='Try: "Assign task Ward 2 water", "Next tab", "Velicham kootu", "Create folder Ward2"'
              />
              <button type="submit" className="btn-secondary" disabled={!adminVoiceInput.trim()}>
                <Send size={14} /> Run
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('NEXT_TAB')}>
              <ArrowRight size={14} className="text-emerald-400" /> Partner Next Tab
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('PREV_TAB')}>
              <ArrowLeft size={14} className="text-emerald-400" /> Partner Prev Tab
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('CLOSE_TAB')}>
              <XSquare size={14} className="text-rose-400" /> Partner Close Tab
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('REMINDER_PING')}>
              <BellRing size={14} className="text-cyan-400" /> Web Reminder
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('BRIGHTNESS_UP')}>
              <Sun size={14} className="text-amber-400" /> Brightness +10%
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('BRIGHTNESS_DOWN')}>
              <Moon size={14} className="text-amber-300" /> Brightness -10%
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('VOLUME_UP')}>
              <Volume2 size={14} className="text-cyan-400" /> Partner Vol +
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => sendPartnerAction('VOLUME_DOWN')}>
              <Volume1 size={14} className="text-cyan-400" /> Partner Vol -
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <input
              className="input-field max-w-xs !py-2 text-xs"
              value={partnerFolderName}
              onChange={(e) => setPartnerFolderName(e.target.value)}
              placeholder="Partner folder name"
            />
            <button
              type="button"
              className="btn-primary !py-2 text-xs"
              onClick={() => sendPartnerAction('CREATE_FOLDER', sanitizeFolderName(partnerFolderName))}
            >
              <FolderPlus size={14} /> Create Partner Folder
            </button>
          </div>
        </SectionCard>

        <div className="grid lg:grid-cols-2 gap-6">
          <SectionCard title="Latest Emergency Alerts" icon={Siren} action={<button onClick={() => setActive('alerts')} className="text-xs text-cyan-400 hover:text-cyan-300">View all</button>}>
            {alerts.length === 0 ? (
              <EmptyState icon={CheckCircle2} text="No alerts — all quiet." />
            ) : (
              <ul className="space-y-3">
                {alerts.slice(0, 4).map((a) => (
                  <li key={a.id} className={`rounded-xl border p-3 ${a.status === 'active' ? 'border-rose-500/40 bg-rose-500/10' : 'border-white/10 bg-slate-900/50'}`}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-semibold text-white">{a.user_name}</span>
                      <StatusBadge status={a.status} />
                    </div>
                    <p className="text-xs text-slate-400">{a.message} · {a.location} · {timeAgo(a.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
          <SectionCard title="Open Issue Reports" icon={FileWarning} action={<button onClick={() => setActive('reports')} className="text-xs text-cyan-400 hover:text-cyan-300">View all</button>}>
            {reports.length === 0 ? (
              <EmptyState icon={CheckCircle2} text="No issue reports yet." />
            ) : (
              <ul className="space-y-3">
                {reports.slice(0, 4).map((r) => (
                  <li key={r.id} className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-semibold text-white capitalize">{r.category.replace('_', ' ')}</span>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={r.severity} />
                        <StatusBadge status={r.status} />
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 line-clamp-1">{r.description}</p>
                    <p className="text-[11px] text-slate-500 mt-1">{r.user_name} · {r.domain} · {timeAgo(r.created_at)}</p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <SectionCard title="Recent Activity" icon={Activity} action={<button onClick={() => setActive('activity')} className="text-xs text-cyan-400 hover:text-cyan-300">View all</button>}>
          {activity.length === 0 ? (
            <EmptyState icon={Activity} text="No activity yet." />
          ) : (
            <ul className="space-y-2.5">
              {activity.slice(0, 6).map((entry) => (
                <li key={entry.id} className="flex items-start gap-3 text-sm">
                  <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                  <div>
                    <p className="text-slate-200"><span className="font-medium text-white">{entry.actor}</span> — {entry.action}</p>
                    {entry.detail && <p className="text-xs text-slate-500">{entry.detail}</p>}
                  </div>
                  <span className="ml-auto text-xs text-slate-600 shrink-0">{timeAgo(entry.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    ),
    tasks: (
      <SectionCard
        title="Task Assignment"
        icon={ClipboardList}
        action={
          <button className="btn-primary !py-2 !px-3 text-xs" onClick={() => setShowTaskForm((v) => !v)}>
            <Plus size={14} /> New Task
          </button>
        }
      >
        {showTaskForm && (
          <form onSubmit={handleCreateTask} className="mb-5 grid sm:grid-cols-2 gap-3 bg-slate-900/70 border border-white/10 rounded-xl p-4 animate-fade-up">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1">Task title</label>
              <input className="input-field" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="e.g. Inspect assembly line 2" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Domain</label>
              <select className="input-field" value={taskDomain} onChange={(e) => setTaskDomain(e.target.value as Domain)}>
                <option value="hospital">Hospital</option>
                <option value="industry">Industry</option>
                <option value="construction">Construction</option>
                <option value="family">Family</option>
                <option value="personal">Personal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Assign to</label>
              <select className="input-field" value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)}>
                {assignableUsers.map((w) => (
                  <option key={w.id} value={w.id}>{w.name} ({w.role})</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1">Description</label>
              <textarea className="input-field min-h-20" value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} placeholder="Details the assignee should know" />
            </div>
            <div className="sm:col-span-2 flex gap-2 justify-end">
              <button type="button" className="btn-secondary" onClick={() => setShowTaskForm(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={creating}>
                {creating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Assign Task
              </button>
            </div>
          </form>
        )}

        <div className="mb-4 grid sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              className="input-field !pl-8 !py-2 text-xs"
              value={taskQuery}
              onChange={(e) => setTaskQuery(e.target.value)}
              placeholder="Search tasks or assignees…"
            />
          </div>
          <select className="input-field !py-2 text-xs" value={taskStatusFilter} onChange={(e) => setTaskStatusFilter(e.target.value as 'all' | TaskStatus)}>
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
          <select className="input-field !py-2 text-xs" value={taskDomainFilter} onChange={(e) => setTaskDomainFilter(e.target.value as 'all' | Domain)}>
            <option value="all">All domains</option>
            <option value="hospital">Hospital</option>
            <option value="industry">Industry</option>
            <option value="construction">Construction</option>
            <option value="family">Family</option>
            <option value="personal">Personal</option>
          </select>
        </div>

        {loading ? (
          <EmptyState icon={Loader2} text="Loading tasks…" />
        ) : filteredTasks.length === 0 ? (
          <EmptyState icon={ClipboardList} text={tasks.length === 0 ? 'No tasks yet. Create one to get started.' : 'No tasks match your filters.'} />
        ) : (
          <ul className="space-y-3">
            {filteredTasks.map((task) => (
              <li key={task.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">{task.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {task.assignee?.name ?? 'Unknown'} · {task.domain} · {timeAgo(task.created_at)}
                    </p>
                    {task.description && <p className="text-sm text-slate-400 mt-1.5">{task.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={task.status} />
                    {task.status === 'pending' && (
                      <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => handleTaskStatus(task, 'in_progress')}>
                        <Eye size={13} /> Start
                      </button>
                    )}
                    {task.status !== 'completed' ? (
                      <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => handleTaskStatus(task, 'completed')}>
                        <CheckCircle2 size={13} /> Complete
                      </button>
                    ) : (
                      <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => handleTaskStatus(task, 'pending')}>
                        <RotateCcw size={13} /> Reopen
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
    alerts: (
      <SectionCard
        title="Emergency Alerts"
        icon={Siren}
        action={
          <div className="flex items-center gap-2">
            <select
              className="input-field !w-auto !py-1.5 !px-2.5 text-xs"
              value={alertFilter}
              onChange={(e) => setAlertFilter(e.target.value as 'all' | AlertStatus)}
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
            </select>
            <button onClick={loadAll} className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
              <RefreshCw size={12} /> Refresh
            </button>
          </div>
        }
      >
        {filteredAlerts.length === 0 ? (
          <EmptyState icon={CheckCircle2} text="No emergency alerts match this view." />
        ) : (
          <ul className="space-y-3">
            {filteredAlerts.map((a) => (
              <li key={a.id} className={`rounded-xl border p-4 ${a.status === 'active' ? 'border-rose-500/50 bg-rose-500/10' : 'border-white/10 bg-slate-900/60'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">{a.user_name} <span className="font-normal text-slate-400 text-xs">· {timeAgo(a.created_at)}</span></p>
                    <p className="text-sm text-slate-300 mt-0.5">{a.message}</p>
                    <p className="text-xs text-slate-500 mt-0.5">Location: {a.location}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={a.status} />
                    {a.status === 'active' && (
                      <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => handleAlertAction(a, 'acknowledged')}>Acknowledge</button>
                    )}
                    {a.status !== 'resolved' && (
                      <button className="btn-primary !py-1.5 !px-2.5 text-xs" onClick={() => handleAlertAction(a, 'resolved')}>Resolve</button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    ),
    reports: (
      <SectionCard
        title="Industrial & Construction Reports"
        icon={FileWarning}
        action={
          <select
            className="input-field !w-auto !py-1.5 !px-2.5 text-xs"
            value={reportFilter}
            onChange={(e) => setReportFilter(e.target.value as 'all' | IssueStatus)}
          >
            <option value="all">All</option>
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
          </select>
        }
      >
        {filteredReports.length === 0 ? (
          <EmptyState icon={FileWarning} text="No issue reports match this filter." />
        ) : (
          <ul className="space-y-3">
            {filteredReports.map((r) => (
              <li key={r.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-semibold text-white capitalize">{r.category.replace('_', ' ')}</span>
                      <StatusBadge status={r.severity} />
                      <span className="text-xs text-slate-500">{r.domain}</span>
                    </div>
                    <p className="text-sm text-slate-300">{r.description}</p>
                    <p className="text-xs text-slate-500 mt-1">{r.user_name} · {timeAgo(r.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={r.status} />
                    {r.status === 'open' && (
                      <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => handleIssueStatus(r, 'investigating')}>Investigate</button>
                    )}
                    {r.status !== 'resolved' && (
                      <button className="btn-primary !py-1.5 !px-2.5 text-xs" onClick={() => handleIssueStatus(r, 'resolved')}>Resolve</button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    ),
    activity: (
      <SectionCard title="Recent Activity" icon={Activity} action={<button onClick={loadAll} className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1"><RefreshCw size={12} /> Refresh</button>}>
        {activity.length === 0 ? (
          <EmptyState icon={Activity} text="No activity recorded yet." />
        ) : (
          <ul className="space-y-2.5">
            {activity.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 text-sm">
                <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                <div>
                  <p className="text-slate-200"><span className="font-medium text-white">{entry.actor}</span> — {entry.action}</p>
                  {entry.detail && <p className="text-xs text-slate-500">{entry.detail}</p>}
                </div>
                <span className="ml-auto text-xs text-slate-600 shrink-0">{timeAgo(entry.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    ),
    accessibility: (
      <AccessibilityControlPanel
        user={user}
        toast={toast}
        onListeningChange={setVoiceListening}
      />
    ),
    workflow: <WorkflowOverview />,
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
      voiceListening={voiceListening || adminVoice.listening}
    >
      <div className="mb-6">
        <h1 className="font-display text-2xl font-bold text-white">{activeItem?.label}</h1>
        <p className="text-sm text-slate-400 mt-0.5">{copy.tagline}</p>
      </div>
      {content[active]}
      <ToastStack toasts={toasts} dismiss={toast.dismiss} />
    </DashboardLayout>
  );
}
