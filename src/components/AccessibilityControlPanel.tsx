import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Accessibility, ArrowLeft, ArrowRight, CheckCircle2, FolderPlus, Mic, MicOff,
  RefreshCw, Send, ShieldCheck, Volume1, Volume2, XSquare, AlertTriangle, Cpu,
  Sun, Moon, Sparkles,
} from 'lucide-react';
import type { AppUser } from '@/lib/types';
import { logActivity } from '@/lib/activity';
import { predictWithJarvisAI } from '@/lib/aiPredictor';
import type { AccessibilityAction } from '@/lib/commands';
import { useLanguage } from '@/lib/languageStore';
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
  'Multilingual STT',
  'NLU Prediction',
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
  const { speechLang, copy } = useLanguage();
  const [agentStatus, setAgentStatus] = useState<LocalAgentStatus>({ online: false });
  const [checking, setChecking] = useState(false);
  const [activeStage, setActiveStage] = useState<number>(-1);
  const [lastPipelineNote, setLastPipelineNote] = useState<string>(copy.speakHint);
  const [nluBadge, setNluBadge] = useState<string | null>(null);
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
      // Ignore if AudioContext unavailable
    }
  }, []);

  const runValidatedAction = useCallback(
    async (action: AccessibilityAction, customFolderName?: string, heardText?: string) => {
      setActiveStage(4);
      const folderArg = action === 'CREATE_FOLDER' ? (customFolderName ?? folderName) : undefined;
      setActiveStage(5);

      try {
        const result = await executeLocalAccessibilityAction(action, folderArg);
        setActiveStage(6);
        setLastPipelineNote(result.message);
        playAlertChime('action');
        speakReply(result.message);
        toast.push('success', result.message);
        await logActivity(user.name, `Accessibility: ${action}`, heardText ?? result.message);
        refreshAgent();
      } catch (err) {
        setActiveStage(6);
        if (err instanceof LocalAgentOfflineError) {
          setLastPipelineNote('Local assistant offline on port 8765 — run "python python-agent\\local_assistant.py".');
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
      setActiveStage(2);
      const predicted = await predictWithJarvisAI(heard, user.role);
      setActiveStage(3);
      const engineLabel = predicted.engine === 'local-nlu' ? 'NLU' : predicted.engine.toUpperCase();
      setNluBadge(
        `${engineLabel} · ${predicted.detectedLanguage.toUpperCase()} · ${Math.round(predicted.confidence * 100)}% · ${predicted.intent.replace(/_/g, ' ')}`,
      );
      setLastPipelineNote(`Heard "${heard}" -> ${predicted.reasoning}`);

      const actionMap: Partial<Record<typeof predicted.intent, AccessibilityAction>> = {
        volume_up: 'VOLUME_UP',
        volume_down: 'VOLUME_DOWN',
        brightness_up: 'BRIGHTNESS_UP',
        brightness_down: 'BRIGHTNESS_DOWN',
        next_tab: 'NEXT_TAB',
        prev_tab: 'PREV_TAB',
        close_tab: 'CLOSE_TAB',
        create_folder: 'CREATE_FOLDER',
      };
      const mappedAction = predicted.authorized ? actionMap[predicted.intent] : undefined;

      if (!mappedAction) {
        setActiveStage(4);
        speakReply(predicted.reply);
        toast.push('error', predicted.reply);
        return;
      }
      await runValidatedAction(mappedAction, predicted.folderName, heard);
    },
    [runValidatedAction, toast, user.role],
  );

  const voice = useVoice({ lang: speechLang, continuous: false, onFinalTranscript: handleTranscript });

  useEffect(() => {
    onListeningChange?.(voice.listening);
    if (voice.listening) {
      setActiveStage(1);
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
        title="Own-Laptop Accessibility Studio (EN · தமிழ் · Tanglish)"
        icon={Accessibility}
        action={
          <button
            type="button"
            onClick={refreshAgent}
            className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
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
                  ? `Windows Local Assistant Active${typeof agentStatus.volumePercent === 'number' ? ` · Volume: ${agentStatus.volumePercent}%` : ''}${typeof agentStatus.brightnessPercent === 'number' ? ` · Brightness: ${agentStatus.brightnessPercent}%` : ''}`
                  : 'Local Windows Assistant not detected on port 8765'}
              </p>
              <p className="text-slate-300 mt-0.5">
                {agentStatus.online
                  ? `Folder sandbox: ${agentStatus.sandboxRoot ?? 'Desktop/VOXACT_Folders'}`
                  : 'Run "python python-agent\\local_assistant.py" on your laptop for volume, brightness, browser tabs, and folder creation.'}
              </p>
            </div>
          </div>
        </div>

        {/* 7-Stage Pipeline Visualizer */}
        <div className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <p className="text-xs uppercase tracking-wider text-slate-400 font-medium flex items-center gap-1.5">
              <Cpu size={13} className="text-cyan-400" /> Voice-to-Action Safety Pipeline
            </p>
            {nluBadge && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
                <Sparkles size={11} /> {nluBadge}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {PIPELINE_STEPS.map((step, index) => {
              const active = activeStage === index;
              const passed = activeStage > index;
              return (
                <div
                  key={step}
                  className={`rounded-xl border px-2.5 py-2 text-center text-[11px] font-medium transition-all ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/20 text-white shadow-sm shadow-cyan-500/30'
                      : passed
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-white/10 bg-slate-900/50 text-slate-400'
                  }`}
                >
                  <span className="block text-[10px] opacity-60">{index + 1}</span>
                  {step}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-cyan-300">{lastPipelineNote}</p>
        </div>

        {/* Push-to-Talk + Live VAD Meter */}
        <div className="flex flex-col items-center py-5 border-y border-white/10">
          <button
            type="button"
            onClick={voice.listening ? voice.stop : voice.start}
            disabled={!speechSupported()}
            className={`w-28 h-28 rounded-full flex items-center justify-center transition-all duration-300 shadow-2xl ${
              voice.listening
                ? 'bg-gradient-to-br from-rose-500 to-red-600 animate-pulse-ring'
                : 'bg-gradient-to-br from-cyan-500 to-indigo-600 hover:scale-105 disabled:opacity-40'
            }`}
            aria-label={voice.listening ? 'Stop push-to-talk' : 'Start push-to-talk'}
          >
            {voice.listening ? <MicOff size={36} className="text-white" /> : <Mic size={36} className="text-white" />}
          </button>
          <p className="mt-3 text-sm font-semibold text-white">
            {voice.listening ? copy.voiceListening : copy.pushToTalk}
          </p>
          {voice.listening && (
            <div className="mt-2 w-60">
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-100"
                  style={{ width: `${Math.max(10, vadLevel)}%` }}
                />
              </div>
              {voice.interim && (
                <p className="mt-1.5 text-xs text-cyan-300 text-center italic">“{voice.interim}”</p>
              )}
            </div>
          )}
          {voice.error && <p className="mt-2 text-xs text-rose-400">{voice.error}</p>}

          <form onSubmit={handleTextSubmit} className="mt-4 w-full max-w-2xl flex gap-2">
            <input
              className="input-field flex-1"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder='Speak or type naturally: "Velicham kootu", "வெளிச்சம் குறை", "Next tab", "Create folder Reports"'
            />
            <button type="submit" className="btn-primary" disabled={!textInput.trim()}>
              <Send size={15} /> Predict & Run
            </button>
          </form>
        </div>

        {/* High-Contrast Accessible Quick Controls */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button type="button" onClick={() => runValidatedAction('VOLUME_UP')} className="btn-secondary !py-4 flex-col gap-1.5 text-xs sm:text-sm">
            <Volume2 size={21} className="text-cyan-400" /> Volume Up
          </button>
          <button type="button" onClick={() => runValidatedAction('VOLUME_DOWN')} className="btn-secondary !py-4 flex-col gap-1.5 text-xs sm:text-sm">
            <Volume1 size={21} className="text-cyan-400" /> Volume Down
          </button>
          <button type="button" onClick={() => runValidatedAction('BRIGHTNESS_UP')} className="btn-secondary !py-4 flex-col gap-1.5 text-xs sm:text-sm">
            <Sun size={21} className="text-amber-400" /> Brightness Up
          </button>
          <button type="button" onClick={() => runValidatedAction('BRIGHTNESS_DOWN')} className="btn-secondary !py-4 flex-col gap-1.5 text-xs sm:text-sm">
            <Moon size={21} className="text-amber-300" /> Brightness Down
          </button>
          <button type="button" onClick={() => runValidatedAction('NEXT_TAB')} className="btn-secondary !py-4 flex-col gap-1.5 text-xs sm:text-sm">
            <ArrowRight size={21} className="text-emerald-400" /> Next Browser Tab
          </button>
          <button type="button" onClick={() => runValidatedAction('PREV_TAB')} className="btn-secondary !py-4 flex-col gap-1.5 text-xs sm:text-sm">
            <ArrowLeft size={21} className="text-emerald-400" /> Prev Browser Tab
          </button>
          <button type="button" onClick={() => runValidatedAction('CLOSE_TAB')} className="btn-secondary !py-4 flex-col gap-1.5 text-xs sm:text-sm">
            <XSquare size={21} className="text-rose-400" /> Close Browser Tab
          </button>
          <div className="card p-3 flex flex-col justify-between gap-2 bg-slate-900/70">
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
          Safety Validation: Only allowlisted accessibility actions execute on your laptop. Arbitrary shell commands are blocked.
        </p>
      </SectionCard>
    </div>
  );
}
