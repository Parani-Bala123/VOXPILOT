import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, MonitorSmartphone, ClipboardList, Check, X, MonitorSpeaker,
  ShieldCheck, Clock, CheckCircle2, Loader2, XCircle, Plus, RefreshCw,
} from 'lucide-react';
import type { ActionRequest, AppUser, DeviceCommand, Task } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/activity';
import { createTask, decideActionRequest, fetchDeviceCommands } from '@/lib/actions';
import { StatCard, SectionCard, EmptyState } from '@/components/Cards';
import { StatusBadge } from '@/components/Badge';
import { DashboardLayout } from '@/components/DashboardLayout';
import type { NavItem } from '@/components/DashboardLayout';
import { ToastStack } from '@/components/Toast';
import { useToasts } from '@/lib/toast';
import { useNotifications } from '@/lib/notifications';
import { DEFAULT_DEVICE_ID, VoiceControlPanel } from '@/components/VoiceControlPanel';

type NavId = 'overview' | 'requests' | 'device';

const ACTION_LABELS: Record<ActionRequest['action'], string> = {
  extra_screen_time: 'Extra screen time',
  new_app_install: 'Install a new app',
  later_bedtime: 'Later bedtime',
  device_unmute: 'Enable voice volume control',
};

export function ParentDashboard({ user, onSignOut }: { user: AppUser; onSignOut: () => void }) {
  const [active, setActive] = useState<NavId>('overview');
  const { toasts, toast } = useToasts();
  const notifications = useNotifications();
  const [voiceListening, setVoiceListening] = useState(false);
  const initialSeededRef = useRef(false);

  const [requests, setRequests] = useState<ActionRequest[]>([]);
  const [childTasks, setChildTasks] = useState<Task[]>([]);
  const [childrenUsers, setChildrenUsers] = useState<AppUser[]>([]);
  const [commands, setCommands] = useState<DeviceCommand[]>([]);
  const [loading, setLoading] = useState(true);

  const [showActivityForm, setShowActivityForm] = useState(false);
  const [activityTitle, setActivityTitle] = useState('');
  const [activityDesc, setActivityDesc] = useState('');
  const [creatingActivity, setCreatingActivity] = useState(false);

  const loadCommands = useCallback(async () => {
    try {
      const list = await fetchDeviceCommands(DEFAULT_DEVICE_ID, 15);
      setCommands(list);
      return;
    } catch {
      const { data } = await supabase
        .from('device_commands')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(15);
      if (data) setCommands(data as DeviceCommand[]);
    }
  }, []);

  const loadAll = useCallback(async () => {
    const [r, t, c] = await Promise.all([
      supabase.from('action_requests').select('*').order('created_at', { ascending: false }).limit(30),
      supabase.from('tasks').select('*').eq('domain', 'family').order('created_at', { ascending: false }).limit(20),
      supabase.from('app_users').select('*').eq('role', 'child').order('name'),
    ]);
    if (r.data) {
      const reqs = r.data as ActionRequest[];
      setRequests(reqs);
      if (!initialSeededRef.current) {
        for (const req of reqs.filter((item) => item.status === 'pending').slice(0, 3)) {
          notifications.notify({
            id: `init-req-${req.id}`,
            title: `Pending request from ${req.child_name}`,
            detail: ACTION_LABELS[req.action] ?? req.action,
            tone: 'warning',
            targetTab: 'requests',
            createdAt: req.created_at,
          });
        }
      }
    }
    if (t.data) setChildTasks(t.data as Task[]);
    if (c.data) setChildrenUsers(c.data as AppUser[]);
    await loadCommands();
    initialSeededRef.current = true;
    setLoading(false);
  }, [loadCommands, notifications]);

  useEffect(() => {
    loadAll();
    const channel = supabase
      .channel('parent-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'action_requests' }, (payload) => {
        const req = payload.new as ActionRequest;
        loadAll();
        toast.push('info', `New request from ${req.child_name}: ${ACTION_LABELS[req.action] ?? req.action}`);
        notifications.notify({
          id: `rt-req-${req.id}`,
          title: `New request from ${req.child_name}`,
          detail: `${ACTION_LABELS[req.action] ?? req.action}${req.reason ? ` — "${req.reason}"` : ''}`,
          tone: 'warning',
          targetTab: 'requests',
          createdAt: req.created_at,
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'action_requests' }, () => loadAll())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks' }, (payload) => {
        const updated = payload.new as Task;
        loadAll();
        if (updated.domain === 'family' && updated.status === 'completed') {
          toast.push('success', `Activity completed: ${updated.title}`);
          notifications.notify({
            id: `rt-child-task-${updated.id}-${updated.completed_at ?? Date.now()}`,
            title: `Child activity completed`,
            detail: updated.title,
            tone: 'success',
            targetTab: 'overview',
          });
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks' }, () => loadAll())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadAll, notifications, toast]);

  async function decide(request: ActionRequest, status: 'approved' | 'denied') {
    try {
      const label = ACTION_LABELS[request.action] ?? request.action;
      await decideActionRequest(request.id, status, user.name, `${request.child_name}: ${label}`);
      toast.push('success', `Request ${status}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not update the request.');
    }
  }

  async function handleAssignActivity(e: React.FormEvent) {
    e.preventDefault();
    const targetChild = childrenUsers[0];
    if (!targetChild) {
      toast.push('error', 'No child account found.');
      return;
    }
    setCreatingActivity(true);
    try {
      await createTask(user, {
        title: activityTitle,
        description: activityDesc,
        domain: 'family',
        assignedTo: targetChild.id,
        assigneeName: targetChild.name,
      });
      setActivityTitle('');
      setActivityDesc('');
      setShowActivityForm(false);
      toast.push('success', `Activity assigned to ${targetChild.name}.`);
      loadAll();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not assign the activity.');
    } finally {
      setCreatingActivity(false);
    }
  }

  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const lastAckCommand = commands.find((c) => c.status === 'completed' || c.status === 'delivered');
  const lastCommand = lastAckCommand ?? commands[0];
  const deviceOnline = lastAckCommand
    ? Date.now() - new Date(lastAckCommand.acknowledged_at ?? lastAckCommand.created_at).getTime() < 30 * 60 * 1000
    : false;

  const navItems: NavItem<NavId>[] = useMemo(
    () => [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'requests', label: 'Action Requests', icon: ClipboardList, badge: pendingCount },
      { id: 'device', label: 'Device Status', icon: MonitorSmartphone },
    ],
    [pendingCount],
  );

  const content = {
    overview: (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={ClipboardList} label="Pending Requests" value={pendingCount} accent="bg-amber-500/20 text-amber-400" hint="Waiting for your decision" />
          <StatCard icon={CheckCircle2} label="Approved" value={requests.filter((r) => r.status === 'approved').length} accent="bg-emerald-500/20 text-emerald-400" />
          <StatCard icon={MonitorSmartphone} label="Child Device" value={deviceOnline ? 'Active' : 'Idle'} accent="bg-sky-600/20 text-sky-400" hint={lastCommand ? `Last seen ${timeAgo(lastCommand.acknowledged_at ?? lastCommand.created_at)}` : 'No recent commands'} />
          <StatCard icon={ShieldCheck} label="Safety Mode" value="On" accent="bg-emerald-500/20 text-emerald-400" hint="Volume control only" />
        </div>
        <SectionCard
          title="Child Activities"
          icon={ClipboardList}
          action={
            <button className="btn-primary !py-2 !px-3 text-xs" onClick={() => setShowActivityForm((v) => !v)}>
              <Plus size={14} /> Assign Activity
            </button>
          }
        >
          {showActivityForm && (
            <form onSubmit={handleAssignActivity} className="mb-4 space-y-3 bg-navy-800/60 border border-navy-600 rounded-xl p-4 animate-fade-up">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Activity title</label>
                <input
                  className="input-field"
                  value={activityTitle}
                  onChange={(e) => setActivityTitle(e.target.value)}
                  placeholder="e.g. Finish math homework"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
                <input
                  className="input-field"
                  value={activityDesc}
                  onChange={(e) => setActivityDesc(e.target.value)}
                  placeholder="Optional instructions for Sam"
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button type="button" className="btn-secondary" onClick={() => setShowActivityForm(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={creatingActivity}>
                  {creatingActivity ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Assign
                </button>
              </div>
            </form>
          )}
          {loading ? (
            <EmptyState icon={Loader2} text="Loading…" />
          ) : childTasks.length === 0 ? (
            <EmptyState icon={ClipboardList} text="No family activities assigned yet." />
          ) : (
            <ul className="space-y-2.5">
              {childTasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 rounded-lg border border-navy-600 bg-navy-800/50 p-3">
                  <div>
                    <p className="text-sm font-medium text-white">{t.title}</p>
                    {t.description && <p className="text-xs text-slate-400 mt-0.5">{t.description}</p>}
                    <p className="text-xs text-slate-500 mt-0.5">{timeAgo(t.created_at)}</p>
                  </div>
                  <StatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    ),
    requests: (
      <SectionCard title="Authorized-Action Requests" icon={ClipboardList}>
        <p className="text-sm text-slate-400 mb-4">
          Requests your child submitted from their device. Approving or denying only changes the
          request status — no hidden device actions are performed.
        </p>
        {loading ? (
          <EmptyState icon={Loader2} text="Loading…" />
        ) : requests.length === 0 ? (
          <EmptyState icon={ClipboardList} text="No requests from your child yet." />
        ) : (
          <ul className="space-y-3">
            {requests.map((r) => (
              <li key={r.id} className="rounded-xl border border-navy-600 bg-navy-800/50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {ACTION_LABELS[r.action] ?? r.action}
                      <span className="ml-2 text-xs font-normal text-slate-500">{r.child_name} · {timeAgo(r.created_at)}</span>
                    </p>
                    {r.reason && <p className="text-sm text-slate-400 mt-1">“{r.reason}”</p>}
                    {r.decided_at && (
                      <p className="text-xs text-slate-500 mt-1">Decided {timeAgo(r.decided_at)}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={r.status} />
                    {r.status === 'pending' && (
                      <>
                        <button className="btn-primary !py-1.5 !px-2.5 text-xs" onClick={() => decide(r, 'approved')}>
                          <Check size={13} /> Approve
                        </button>
                        <button className="btn-secondary !py-1.5 !px-2.5 text-xs" onClick={() => decide(r, 'denied')}>
                          <X size={13} /> Deny
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    ),
    device: (
      <div className="space-y-6">
        <SectionCard
          title="Child Device Status"
          icon={MonitorSmartphone}
          action={
            <button onClick={loadCommands} className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1">
              <RefreshCw size={12} /> Refresh
            </button>
          }
        >
          <div className="flex items-center gap-4 rounded-xl border border-navy-600 bg-navy-800/50 p-4">
            <div className={`p-3 rounded-xl ${deviceOnline ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-500/15 text-slate-400'}`}>
              <MonitorSpeaker size={24} />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Registered device — {DEFAULT_DEVICE_ID}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {deviceOnline
                  ? `Agent responsive (${timeAgo(lastAckCommand!.acknowledged_at ?? lastAckCommand!.created_at)})`
                  : 'No recent agent acknowledgements'}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-3 flex items-center gap-1.5">
            <ShieldCheck size={12} className="text-emerald-400" />
            Parental safety mode: only explicit volume up/down commands can reach this device. No other
            remote actions are permitted.
          </p>
        </SectionCard>

        <SectionCard title="Device Command History" icon={Clock}>
          {commands.length === 0 ? (
            <EmptyState icon={Clock} text="No device commands yet." />
          ) : (
            <ul className="space-y-2.5">
              {commands.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-navy-600 bg-navy-800/50 p-3">
                  <div className="flex items-center gap-2.5">
                    {c.status === 'completed' ? (
                      <CheckCircle2 size={15} className="text-emerald-400" />
                    ) : c.status === 'failed' ? (
                      <XCircle size={15} className="text-red-400" />
                    ) : (
                      <Clock size={15} className="text-slate-500" />
                    )}
                    <div>
                      <p className="text-sm text-white">{c.command_type.replace('_', ' ').toLowerCase()}</p>
                      <p className="text-xs text-slate-500">{timeAgo(c.created_at)}{c.result_note ? ` · ${c.result_note}` : ''}</p>
                    </div>
                  </div>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <VoiceControlPanel
          user={user}
          toast={toast}
          allowDeviceIdEdit={false}
          showCommandLog={false}
          onListeningChange={setVoiceListening}
          onActionSuccess={loadCommands}
        />
      </div>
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
        <p className="text-sm text-slate-400 mt-0.5">Family safety, with full transparency</p>
      </div>
      {content[active]}
      <ToastStack toasts={toasts} dismiss={toast.dismiss} />
    </DashboardLayout>
  );
}
