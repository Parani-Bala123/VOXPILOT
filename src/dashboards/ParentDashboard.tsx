import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, MonitorSmartphone, ClipboardList, Check, X, MonitorSpeaker,
  ShieldCheck, Clock, CheckCircle2, Loader2, XCircle, Plus, RefreshCw,
  KeyRound, Gamepad2, ArrowRight, ArrowLeft, XSquare,
  Volume2, Volume1, Accessibility, Sun, Moon, FolderPlus,
} from 'lucide-react';
import type { ActionRequest, AppUser, DeviceCommand, Task } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { logActivity, timeAgo } from '@/lib/activity';
import { createTask, decideActionRequest, fetchDeviceCommands } from '@/lib/actions';
import { parseParentalRemoteCommand, sanitizeFolderName } from '@/lib/commands';
import type { JarvisPrediction } from '@/lib/aiPredictor';
import { useLanguage } from '@/lib/languageStore';
import { sendParentRemoteCommand, verifyChildSecurityCode } from '@/lib/remoteBridge';
import type { ParentalRemoteAction } from '@/lib/commands';
import { JarvisAssistantCard } from '@/components/JarvisAssistantCard';
import { StatCard, SectionCard, EmptyState } from '@/components/Cards';
import { StatusBadge } from '@/components/Badge';
import { DashboardLayout } from '@/components/DashboardLayout';
import type { NavItem } from '@/components/DashboardLayout';
import { ToastStack } from '@/components/Toast';
import { useToasts } from '@/lib/toast';
import { useNotifications } from '@/lib/notifications';
import { DEFAULT_DEVICE_ID, VoiceControlPanel } from '@/components/VoiceControlPanel';
import { AccessibilityControlPanel } from '@/components/AccessibilityControlPanel';

type NavId = 'overview' | 'requests' | 'device' | 'accessibility';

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
  const { copy } = useLanguage();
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

  const [securityCodeInput, setSecurityCodeInput] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [pairedChild, setPairedChild] = useState<{ code: string; name: string } | null>(null);
  const [childFolderName, setChildFolderName] = useState('Study_Notes');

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
            title: 'Child activity completed',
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

  async function handlePairChild(e: React.FormEvent) {
    e.preventDefault();
    setVerifyingCode(true);
    const result = await verifyChildSecurityCode(securityCodeInput, user.name);
    setVerifyingCode(false);
    if (!result.valid) {
      toast.push('error', result.reason ?? 'Could not verify the Child security code.');
      return;
    }
    const cleanCode = securityCodeInput.trim();
    setPairedChild({ code: cleanCode, name: result.childName ?? 'Sam Child' });
    toast.push('success', `Paired securely with ${result.childName ?? 'Child device'}.`);
    await logActivity(user.name, 'Child device paired', `Verified session security code for ${result.childName ?? 'Child'}`);
  }

  const dispatchPairedAction = useCallback(
    async (action: ParentalRemoteAction, reply: string, explicitFolderName?: string) => {
      if (!pairedChild) {
        toast.push('error', 'Enter and verify the Child login Security Code first.');
        return;
      }
      const folderName =
        action === 'CREATE_FOLDER'
          ? sanitizeFolderName(explicitFolderName ?? childFolderName)
          : undefined;
      await sendParentRemoteCommand({
        securityCode: pairedChild.code,
        action,
        folderName,
        parentName: user.name,
        sentAt: new Date().toISOString(),
      });
      await logActivity(user.name, `Parental remote: ${action}`, `Target: ${pairedChild.name}${folderName ? ` (${folderName})` : ''}`);
      toast.push('success', reply);
    },
    [childFolderName, pairedChild, toast, user.name],
  );

  const executeParentalRemote = useCallback(
    async (text: string, explicitFolderName?: string) => {
      const parsed = parseParentalRemoteCommand(text);
      if (!parsed.valid || !parsed.action) {
        toast.push('error', parsed.reply);
        return;
      }
      try {
        await dispatchPairedAction(parsed.action, parsed.reply, explicitFolderName ?? parsed.folderName);
      } catch (err) {
        toast.push('error', err instanceof Error ? err.message : 'Remote command failed.');
      }
    },
    [dispatchPairedAction, toast],
  );

  const executeJarvisParent = useCallback(
    async (prediction: JarvisPrediction) => {
      const actionMap: Partial<Record<JarvisPrediction['intent'], ParentalRemoteAction>> = {
        close_game: 'CLOSE_GAME_APP',
        close_tab: 'CLOSE_TAB',
        next_tab: 'NEXT_TAB',
        prev_tab: 'PREV_TAB',
        volume_up: 'VOLUME_UP',
        volume_down: 'VOLUME_DOWN',
        brightness_up: 'BRIGHTNESS_UP',
        brightness_down: 'BRIGHTNESS_DOWN',
        create_folder: 'CREATE_FOLDER',
      };
      const action = actionMap[prediction.intent];
      if (!action) return;
      await dispatchPairedAction(action, prediction.reply, prediction.folderName);
    },
    [dispatchPairedAction],
  );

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
      { id: 'overview', label: copy.overview, icon: LayoutDashboard },
      { id: 'requests', label: copy.requests, icon: ClipboardList, badge: pendingCount },
      { id: 'device', label: copy.deviceControl, icon: MonitorSmartphone },
      { id: 'accessibility', label: copy.accessibility, icon: Accessibility },
    ],
    [copy, pendingCount],
  );

  const pairingControlCard = (
    <SectionCard
      title="Paired Child Full Device Control (Browser Tabs, Brightness, Volume, Folders)"
      icon={KeyRound}
      action={
        pairedChild ? (
          <span className="text-xs text-emerald-400 font-medium flex items-center gap-1">
            <ShieldCheck size={14} /> Paired with {pairedChild.name}
          </span>
        ) : undefined
      }
    >
      {!pairedChild ? (
        <form onSubmit={handlePairChild} className="space-y-3">
          <p className="text-xs text-slate-400 leading-relaxed">
            Ask your child for the 6-digit Security Code generated on their dashboard at login. Once verified, your voice commands control their actual browser tabs, screen brightness, system volume, gaming session, and folders.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              className="input-field max-w-[200px] tracking-widest font-mono text-center"
              value={securityCodeInput}
              onChange={(e) => setSecurityCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6-digit code"
              maxLength={6}
              required
            />
            <button type="submit" className="btn-primary" disabled={verifyingCode || securityCodeInput.length !== 6}>
              {verifyingCode ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
              Verify & Pair
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
            <p className="text-xs text-emerald-200">
              Verified Security Code <code className="font-mono font-bold">{pairedChild.code}</code> — commands execute on <strong>{pairedChild.name}</strong>&apos;s Windows browser &amp; OS.
            </p>
            <button
              type="button"
              onClick={() => {
                setPairedChild(null);
                setSecurityCodeInput('');
              }}
              className="text-xs text-slate-300 hover:text-white underline"
            >
              Unpair
            </button>
          </div>

          <JarvisAssistantCard
            user={user}
            toast={toast}
            title="Guardian Jarvis — Child Device Control"
            subtitle="Speak naturally in English, Tamil, or Tanglish to close gaming apps, switch/close browser tabs, adjust brightness/volume, or create folders on your child's laptop."
            placeholder='e.g. "Close their game now", "Screen romba bright ah iruku kammi pannu", "Next browser tab"'
            examples={['Close the gaming app', 'Velicham kammi pannu', 'Next browser tab', 'Create folder Homework']}
            onExecutePrediction={executeJarvisParent}
            onListeningChange={setVoiceListening}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <button type="button" className="btn-danger !py-2.5 text-xs" onClick={() => executeParentalRemote('Close game')}>
              <Gamepad2 size={14} /> Close Game
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => executeParentalRemote('Next tab')}>
              <ArrowRight size={14} className="text-emerald-400" /> Next Browser Tab
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => executeParentalRemote('Previous tab')}>
              <ArrowLeft size={14} className="text-emerald-400" /> Prev Browser Tab
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => executeParentalRemote('Close tab')}>
              <XSquare size={14} className="text-rose-400" /> Close Browser Tab
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => executeParentalRemote('Brightness up')}>
              <Sun size={14} className="text-amber-400" /> Brightness +10%
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => executeParentalRemote('Brightness down')}>
              <Moon size={14} className="text-amber-300" /> Brightness -10%
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => executeParentalRemote('Volume up')}>
              <Volume2 size={14} className="text-cyan-400" /> Volume Up
            </button>
            <button type="button" className="btn-secondary !py-2.5 text-xs" onClick={() => executeParentalRemote('Volume down')}>
              <Volume1 size={14} className="text-cyan-400" /> Volume Down
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              className="input-field max-w-xs !py-2 text-xs"
              value={childFolderName}
              onChange={(e) => setChildFolderName(e.target.value)}
              placeholder="Partner folder name"
            />
            <button
              type="button"
              className="btn-primary !py-2 text-xs"
              onClick={() => executeParentalRemote(`Create folder ${childFolderName}`, childFolderName)}
            >
              <FolderPlus size={14} /> Create Folder on Child Device
            </button>
          </div>
        </div>
      )}
    </SectionCard>
  );

  const content = {
    overview: (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={ClipboardList} label="Pending Requests" value={pendingCount} accent="bg-amber-500/20 text-amber-300" hint="Waiting for your decision" />
          <StatCard icon={CheckCircle2} label="Approved" value={requests.filter((r) => r.status === 'approved').length} accent="bg-emerald-500/20 text-emerald-300" />
          <StatCard icon={MonitorSmartphone} label="Child Device" value={pairedChild ? 'Paired' : deviceOnline ? 'Active' : 'Idle'} accent="bg-cyan-500/20 text-cyan-300" hint={lastCommand ? `Last seen ${timeAgo(lastCommand.acknowledged_at ?? lastCommand.created_at)}` : 'Enter security code'} />
          <StatCard icon={ShieldCheck} label="Safety Mode" value="On" accent="bg-emerald-500/20 text-emerald-300" hint="Security-code verified" />
        </div>

        {pairingControlCard}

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
            <form onSubmit={handleAssignActivity} className="mb-4 space-y-3 bg-slate-900/70 border border-white/10 rounded-xl p-4 animate-fade-up">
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
                <li key={t.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3">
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
          request status — remote actions require the child&apos;s Security Code.
        </p>
        {loading ? (
          <EmptyState icon={Loader2} text="Loading…" />
        ) : requests.length === 0 ? (
          <EmptyState icon={ClipboardList} text="No requests from your child yet." />
        ) : (
          <ul className="space-y-3">
            {requests.map((r) => (
              <li key={r.id} className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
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
        {pairingControlCard}

        <SectionCard
          title="Child Device Status"
          icon={MonitorSmartphone}
          action={
            <button onClick={loadCommands} className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
              <RefreshCw size={12} /> Refresh
            </button>
          }
        >
          <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-slate-900/60 p-4">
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
        </SectionCard>

        <SectionCard title="Device Command History" icon={Clock}>
          {commands.length === 0 ? (
            <EmptyState icon={Clock} text="No device commands yet." />
          ) : (
            <ul className="space-y-2.5">
              {commands.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3">
                  <div className="flex items-center gap-2.5">
                    {c.status === 'completed' ? (
                      <CheckCircle2 size={15} className="text-emerald-400" />
                    ) : c.status === 'failed' ? (
                      <XCircle size={15} className="text-rose-400" />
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
    accessibility: (
      <AccessibilityControlPanel
        user={user}
        toast={toast}
        onListeningChange={setVoiceListening}
        onNextTab={() => {
          const order: NavId[] = ['overview', 'requests', 'device', 'accessibility'];
          setActive((prev) => order[(order.indexOf(prev) + 1) % order.length]);
        }}
        onPrevTab={() => {
          const order: NavId[] = ['overview', 'requests', 'device', 'accessibility'];
          setActive((prev) => order[(order.indexOf(prev) - 1 + order.length) % order.length]);
        }}
        onCloseTab={() => setActive('overview')}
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
      <ToastStack toasts={toasts} dismiss={toast.dismiss} />
    </DashboardLayout>
  );
}
