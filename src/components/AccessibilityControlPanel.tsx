import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Accessibility, ArrowLeft, ArrowRight, CheckCircle2, FolderPlus, Mic, MicOff,
  RefreshCw, Send, ShieldCheck, Volume1, Volume2, XSquare, AlertTriangle, Cpu,
} from 'lucide-react';
import type { AppUser } from '@/lib/types';
import { logActivity } from '@/lib/activity';
import { parseAccessibilityCommand } from '@/lib/commands';
import type { AccessibilityAction } from '@/lib/commands';
import {
  LocalAgentOfflineError,
  checkLocalAccessibilityAgent,
  executeLocalAccessibilityAction,
  playAlertChime,
} from '@/lib/remoteBridge';
import type { LocalAgentStatus } from '@/lib/remoteBridge';
import { speakReply, speechSupported, useVoice } from '@/lib/useVoice';
import { SectionCard } from '@/components/Cards';
import type { ToastApi } from '@/lib/toast';

const PIPELINE_STEPS = [
  'Audio Capture',
  'VAD / Push-to-Talk',
  'STT',
  'Intent Parsing',
  'Safety Validation',
  'OS Action',
  'User Feedback',
] as const;

export function AccessibilityControlPanel({
  user,
  toast,
  onListeningChange,
}: {
  user: AppUser;
  toast: ToastApi;
  onListeningChange?: (listening: boolean) => void;
}) {
  const [agentStatus, setAgentStatus] = useState<LocalAgentStatus>({ online: false });
  const [checking, setChecking] = useState(false);
  const [activeStage, setActiveStage] = useState<number>(-1);
  const [lastPipelineNote, setLastPipelineNote] = useState<string>('Ready — tap Push-to-Talk or choose a quick action below.');
  const [textInput, setTextInput] = useState('');
  const [folderName, setFolderName] = useState('VOXACT_Notes');
  const [vadLevel, setVadLevel] = useState(0);
  const vadCleanupRef = useRef<(() => void) | null>(null);

  const refreshAgent = useCallback(async () => {
    setChecking(true);
    const status = await checkLocalAccessibilityAgent();
    setAgentStatus(status);
    setChecking(false);
  }, []);

  useEffect(() => {
    refreshAgent();
  }, [refreshAgent]);

  const stopVadMeter = useCallback(() => {
    vadCleanupRef.current?.();
    vadCleanupRef.current = null;
    setVadLevel(0);
  }, []);

  const startVadMeter = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((sum, v) => sum + v, 0) / data.length;
        setVadLevel(Math.min(100, Math.round((avg / 90) * 100)));
        raf = window.requestAnimationFrame(tick);
      };
      tick();

      vadCleanupRef.current = () => {
        window.cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
      };
    } catch {
      // Mic permission or AudioContext unavailable — Web Speech fallback still works.
    }
  }, []);

  const runValidatedAction = useCallback(
    async (action: AccessibilityAction, customFolderName?: string, heardText?: string) => {
      setActiveStage(4); // Safety Validation
      const folderArg = action === 'CREATE_FOLDER' ? (customFolderName ?? folderName) : undefined;
      setActiveStage(5); // OS Action

      try {
        const result = await executeLocalAccessibilityAction(action, folderArg);
        setActiveStage(6); // User Feedback
        setLastPipelineNote(result.message);
        playAlertChime('action');
        speakReply(result.message);
        toast.push('success', result.message);
        await logActivity(user.name, `Accessibility: ${action}`, heardText ?? result.message);
        refreshAgent();
      } catch (err) {
        setActiveStage(6);
        if (err instanceof LocalAgentOfflineError) {
          setLastPipelineNote(`Local assistant offline on port 8765 — run "python python-agent\\local_assistant.py".`);
          toast.push('warning', `Run "python python-agent\\local_assistant.py" on this laptop to execute ${action}.`);
        } else {
          const msg = err instanceof Error ? err.message : `Could not execute ${action}`;
          setLastPipelineNote(msg);
          toast.push('error', msg);
        }
        refreshAgent();
      }
    },
    [folderName, refreshAgent, toast, user.name],
  );

  const handleTranscript = useCallback(
    async (heard: string) => {
      setActiveStage(2); // STT
      const parsed = parseAccessibilityCommand(heard);
      setActiveStage(3); // Intent Parsing
      setLastPipelineNote(`Heard "${heard}" -> ${parsed.label} (${parsed.validationNote})`);

      if (!parsed.valid || !parsed.action) {
        setActiveStage(4);
        speakReply(parsed.reply);
        toast.push('error', parsed.reply);
        return;
      }
      await runValidatedAction(parsed.action, parsed.folderName, heard);
    },
    [runValidatedAction, toast],
  );

  const voice = useVoice({ continuous: false, onFinalTranscript: handleTranscript });

  useEffect(() => {
    onListeningChange?.(voice.listening);
    if (voice.listening) {
      setActiveStage(1); // VAD / Push-to-Talk
      startVadMeter();
    } else {
      stopVadMeter();
    }
  }, [onListeningChange, startVadMeter, stopVadMeter, voice.listening]);

  useEffect(() => () => stopVadMeter(), [stopVadMeter]);

  async function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = textInput.trim();
    if (!cleaned) return;
    setTextInput('');
    await handleTranscript(cleaned);
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Own-Laptop Accessibility Control (Hands-Free)"
        icon={Accessibility}
        action={
          <button
            type="button"
            onClick={refreshAgent}
            className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1"
          >
            <RefreshCw size={12} className={checking ? 'animate-spin' : ''} />
            {agentStatus.online ? 'Local Assistant Connected' : 'Check Local Assistant'}
          </button>
        }
      >
        <div
          className={`mb-4 rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
            agentStatus.online
              ? 'border-emerald-500/40 bg-emerald-500/10'
              : 'border-amber-500/40 bg-amber-500/10'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {agentStatus.online ? (
              <CheckCircle2 size={17} className="text-emerald-400 mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle size={17} className="text-amber-400 mt-0.5 shrink-0" />
            )}
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-white">
                {agentStatus.online
                  ? `Windows Local Accessibility Agent Active${typeof agentStatus.volumePercent === 'number' ? ` · System Volume: ${agentStatus.volumePercent}%` : ''}`
                  : 'Local Windows Accessibility Assistant not detected on http://127.0.0.1:8765'}
              </p>
              <p className="text-slate-300 mt-0.5">
                {agentStatus.online
                  ? `Safe folder sandbox: ${agentStatus.sandboxRoot ?? 'Desktop/VOXACT_Folders'}`
                  : 'Run "python python-agent\\local_assistant.py" on your laptop to control your own volume, browser tabs, and sandboxed folders.'}
              </p>
            </div>
          </div>
        </div>

        {/* 7-Stage Pipeline Visualizer */}
        <div className="mb-5">
          <p className="text-xs uppercase tracking-wider text-slate-400 font-medium mb-2 flex items-center gap-1.5">
            <Cpu size={13} className="text-sky-400" /> Voice-to-Action Safety Pipeline
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {PIPELINE_STEPS.map((step, index) => {
              const active = activeStage === index;
              const passed = activeStage > index;
              return (
                <div
                  key={step}
                  className={`rounded-lg border px-2.5 py-2 text-center text-[11px] font-medium transition-all ${
                    active
                      ? 'border-sky-400 bg-sky-500/20 text-white shadow-sm shadow-sky-500/30'
                      : passed
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-navy-700 bg-navy-800/40 text-slate-400'
                  }`}
                >
                  <span className="block text-[10px] opacity-60">{index + 1}</span>
                  {step}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-sky-300">{lastPipelineNote}</p>
        </div>

        {/* Push-to-Talk + Live VAD Meter */}
        <div className="flex flex-col items-center py-4 border-y border-navy-700/60">
          <button
            type="button"
            onClick={voice.listening ? voice.stop : voice.start}
            disabled={!speechSupported()}
            className={`w-28 h-28 rounded-full flex items-center justify-center transition-all duration-300 ${
              voice.listening
                ? 'bg-red-600 animate-pulse-ring'
                : 'bg-sky-600 hover:bg-sky-500 hover:scale-105 disabled:opacity-40'
            }`}
            aria-label={voice.listening ? 'Stop push-to-talk' : 'Start push-to-talk'}
          >
            {voice.listening ? <MicOff size={36} className="text-white" /> : <Mic size={36} className="text-white" />}
          </button>
          <p className="mt-3 text-sm font-semibold text-white">
            {voice.listening ? 'Listening (VAD Active)… speak a command' : 'Push-to-Talk: Own System Control'}
          </p>
          {voice.listening && (
            <div className="mt-2 w-56">
              <div className="h-2 rounded-full bg-navy-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-100"
                  style={{ width: `${Math.max(10, vadLevel)}%` }}
                />
              </div>
              {voice.interim && (
                <p className="mt-1.5 text-xs text-sky-300 text-center italic">“{voice.interim}”</p>
              )}
            </div>
          )}
          {voice.error && <p className="mt-2 text-xs text-red-400">{voice.error}</p>}

          <form onSubmit={handleTextSubmit} className="mt-4 w-full max-w-xl flex gap-2">
            <input
              className="input-field flex-1"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder='Try: "Volume up", "Next tab", "Close tab", or "Create folder Medical_Records"'
            />
            <button type="submit" className="btn-primary" disabled={!textInput.trim()}>
              <Send size={15} /> Run
            </button>
          </form>
        </div>

        {/* High-Contrast Accessible Quick Controls */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => runValidatedAction('VOLUME_UP')}
            className="btn-secondary !py-4 flex-col gap-1.5 text-sm"
          >
            <Volume2 size={22} className="text-sky-400" /> Increase Volume
          </button>
          <button
            type="button"
            onClick={() => runValidatedAction('VOLUME_DOWN')}
            className="btn-secondary !py-4 flex-col gap-1.5 text-sm"
          >
            <Volume1 size={22} className="text-sky-400" /> Decrease Volume
          </button>
          <button
            type="button"
            onClick={() => runValidatedAction('NEXT_TAB')}
            className="btn-secondary !py-4 flex-col gap-1.5 text-sm"
          >
            <ArrowRight size={22} className="text-emerald-400" /> Next Tab
          </button>
          <button
            type="button"
            onClick={() => runValidatedAction('PREV_TAB')}
            className="btn-secondary !py-4 flex-col gap-1.5 text-sm"
          >
            <ArrowLeft size={22} className="text-emerald-400" /> Previous Tab
          </button>
          <button
            type="button"
            onClick={() => runValidatedAction('CLOSE_TAB')}
            className="btn-secondary !py-4 flex-col gap-1.5 text-sm"
          >
            <XSquare size={22} className="text-amber-400" /> Close Tab
          </button>
          <div className="card p-3 flex flex-col justify-between gap-2 bg-navy-800/60">
            <input
              className="input-field !py-1.5 text-xs"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="Folder name"
            />
            <button
              type="button"
              onClick={() => runValidatedAction('CREATE_FOLDER', folderName)}
              className="btn-primary !py-2 text-xs w-full"
            >
              <FolderPlus size={15} /> Create Folder
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-500 mt-4 flex items-center gap-1.5">
          <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
          Safety Validation: Only allowlisted accessibility actions run on your own laptop. Arbitrary shell commands are blocked.
        </p>
      </SectionCard>
    </div>
  );
}
