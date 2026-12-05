import { useCallback, useEffect, useState } from 'react';
import {
  Mic, MicOff, Volume2, Volume1, Send, AlertTriangle, MonitorSpeaker,
  Keyboard, CheckCircle2, Radio, Clock, XCircle, RefreshCw, VolumeX, Sparkles,
} from 'lucide-react';
import type { AppUser, CommandType, DeviceCommand } from '@/lib/types';
import { timeAgo } from '@/lib/activity';
import { speakReply, speechSupported, useVoice } from '@/lib/useVoice';
import { phrasesForRole } from '@/lib/commands';
import { predictWithJarvisAI } from '@/lib/aiPredictor';
import type { AccessibilityAction } from '@/lib/commands';
import { executeLocalOrMobileAction } from '@/lib/remoteBridge';
import { applyMobileWebAction, isMobileDevice } from '@/lib/mobileWebFallback';
import { useLanguage } from '@/lib/languageStore';
import {
  fetchDeviceCommands,
  raiseEmergencyAlert,
  reportIssue,
  sendVolumeCommand,
} from '@/lib/actions';
import { SectionCard, EmptyState } from '@/components/Cards';
import { StatusBadge } from '@/components/Badge';
import type { ToastApi } from '@/lib/toast';

export interface CommandRecord {
  id: number;
  heard: string;
  label: string;
  status: 'sent' | 'failed' | 'unknown';
  detail: string;
  time: string;
}

export const DEFAULT_DEVICE_ID = 'voxact-laptop-01';

export function VoiceControlPanel({
  user,
  toast,
  deviceId = DEFAULT_DEVICE_ID,
  allowDeviceIdEdit = true,
  showCommandLog = true,
  onListeningChange,
  onActionSuccess,
  onNextTab,
  onPrevTab,
  onCloseTab,
}: {
  user: AppUser;
  toast: ToastApi;
  deviceId?: string;
  allowDeviceIdEdit?: boolean;
  showCommandLog?: boolean;
  onListeningChange?: (listening: boolean) => void;
  onActionSuccess?: () => void;
  onNextTab?: () => void;
  onPrevTab?: () => void;
  onCloseTab?: () => void;
}) {
  const { speechLang, copy } = useLanguage();
  const [targetDeviceId, setTargetDeviceId] = useState(deviceId);
  const [textCommand, setTextCommand] = useState('');
  const [commandLog, setCommandLog] = useState<CommandRecord[]>([]);
  const [deviceCommands, setDeviceCommands] = useState<DeviceCommand[]>([]);
  const [loadingCommands, setLoadingCommands] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState(false);

  const loadDeviceCommands = useCallback(async () => {
    const cleanId = targetDeviceId.trim() || DEFAULT_DEVICE_ID;
    setLoadingCommands(true);
    try {
      const list = await fetchDeviceCommands(cleanId, 8);
      setDeviceCommands(list);
    } catch {
      // Ignore if Edge Function not deployed yet
    } finally {
      setLoadingCommands(false);
    }
  }, [targetDeviceId]);

  useEffect(() => {
    loadDeviceCommands();
  }, [loadDeviceCommands]);

  const hasActiveCommand = deviceCommands.some(
    (c) => c.status === 'pending' || c.status === 'delivered',
  );

  useEffect(() => {
    if (!hasActiveCommand) return;
    const timer = window.setInterval(loadDeviceCommands, 3000);
    return () => window.clearInterval(timer);
  }, [hasActiveCommand, loadDeviceCommands]);

  const executeIntent = useCallback(
    async (heard: string) => {
      const predicted = await predictWithJarvisAI(heard, user.role);
      const engineLabel = predicted.engine === 'local-nlu' ? 'NLU' : predicted.engine.toUpperCase();
      const nluInfo = ` [${engineLabel} · ${predicted.detectedLanguage.toUpperCase()} · ${Math.round(predicted.confidence * 100)}%]`;
      const record: CommandRecord = {
        id: Date.now() + Math.random(),
        heard,
        label: `${predicted.intent.replace(/_/g, ' ')}${nluInfo}`,
        status: 'unknown',
        detail: '',
        time: new Date().toISOString(),
      };
      const cleanDeviceId = targetDeviceId.trim() || DEFAULT_DEVICE_ID;

      try {
        if (!predicted.authorized) {
          record.status = 'failed';
          record.detail = predicted.reasoning;
          toast.push('error', predicted.reply);
        } else if (predicted.intent === 'help') {
          await raiseEmergencyAlert(user, 'Voice command — current location', heard);
          record.status = 'sent';
          record.detail = 'Emergency alert raised';
          toast.push('warning', predicted.reply);
          onActionSuccess?.();
        } else if (predicted.intent === 'need_water') {
          await raiseEmergencyAlert(user, 'Patient bedside / current location', `Service request: ${heard}`);
          record.status = 'sent';
          record.detail = 'Water / service alert sent to admin';
          toast.push('warning', predicted.reply);
          onActionSuccess?.();
        } else if (predicted.intent === 'machine_failure') {
          await reportIssue(user, {
            category: 'machine_failure',
            domain: user.domain === 'construction' ? 'construction' : 'industry',
            description: `Machine failure reported via voice: "${heard}"`,
            severity: 'high',
          });
          record.status = 'sent';
          record.detail = 'Issue report filed';
          toast.push('success', predicted.reply);
          onActionSuccess?.();
        } else if (predicted.intent === 'construction_hazard') {
          await reportIssue(user, {
            category: 'safety_hazard',
            domain: 'construction',
            description: `Workplace hazard reported via voice: "${heard}"`,
            severity: 'high',
          });
          record.status = 'sent';
          record.detail = 'Issue report filed';
          toast.push('success', predicted.reply);
          onActionSuccess?.();
        } else if (predicted.intent === 'volume_up' || predicted.intent === 'volume_down') {
          const cmdType: CommandType = predicted.intent === 'volume_up' ? 'VOLUME_UP' : 'VOLUME_DOWN';
          await sendVolumeCommand(user, cmdType, cleanDeviceId);
          if (isMobileDevice()) {
            const mobileRes = applyMobileWebAction(cmdType);
            record.detail = `${mobileRes.message} · Sent to ${cleanDeviceId}`;
          } else {
            record.detail = `Sent to ${cleanDeviceId}`;
          }
          record.status = 'sent';
          toast.push('info', predicted.reply);
          loadDeviceCommands();
          onActionSuccess?.();
        } else {
          const localMap: Partial<Record<typeof predicted.intent, AccessibilityAction>> = {
            brightness_up: 'BRIGHTNESS_UP',
            brightness_down: 'BRIGHTNESS_DOWN',
            next_tab: 'NEXT_TAB',
            prev_tab: 'PREV_TAB',
            close_tab: 'CLOSE_TAB',
            create_folder: 'CREATE_FOLDER',
          };
          const localAction = localMap[predicted.intent];
          if (localAction) {
            const res = await executeLocalOrMobileAction(localAction, predicted.folderName, {
              onNextTab,
              onPrevTab,
              onCloseTab,
            });
            record.status = 'sent';
            record.detail = res.message;
            toast.push('success', res.message);
          } else {
            record.status = 'failed';
            record.detail = 'Not an approved command';
            toast.push('error', predicted.reply);
          }
        }

        if (voiceFeedback) {
          speakReply(predicted.reply);
        }
      } catch (err) {
        record.status = 'failed';
        record.detail = err instanceof Error ? err.message : 'Command failed';
        toast.push('error', record.detail);
      }
      setCommandLog((prev) => [record, ...prev].slice(0, 20));
    },
    [loadDeviceCommands, onActionSuccess, onCloseTab, onNextTab, onPrevTab, targetDeviceId, toast, user, voiceFeedback],
  );

  const voice = useVoice({ lang: speechLang, onFinalTranscript: executeIntent });

  useEffect(() => {
    onListeningChange?.(voice.listening);
  }, [onListeningChange, voice.listening]);

  async function handleTextCommand(e: React.FormEvent) {
    e.preventDefault();
    const text = textCommand.trim();
    if (!text) return;
    setTextCommand('');
    await executeIntent(text);
  }

  async function handleVolume(commandType: CommandType) {
    const cleanDeviceId = targetDeviceId.trim() || DEFAULT_DEVICE_ID;
    try {
      await sendVolumeCommand(user, commandType, cleanDeviceId);
      const label = commandType === 'VOLUME_UP' ? 'Volume up' : 'Volume down';
      toast.push('info', `${label} command sent to ${cleanDeviceId}.`);
      setCommandLog((prev) =>
        [
          {
            id: Date.now() + Math.random(),
            heard: label,
            label,
            status: 'sent' as const,
            detail: `Sent to ${cleanDeviceId}`,
            time: new Date().toISOString(),
          },
          ...prev,
        ].slice(0, 20),
      );
      loadDeviceCommands();
      onActionSuccess?.();
    } catch (err) {
      toast.push('error', err instanceof Error ? err.message : 'Could not send the command.');
    }
  }

  const phrases = phrasesForRole(user.role);
  const voiceAvailable = speechSupported();

  return (
    <div className="space-y-6">
      <SectionCard
        title="Multilingual Voice Control (EN · தமிழ் · Tanglish)"
        icon={Mic}
        action={
          <button
            type="button"
            onClick={() => setVoiceFeedback((v) => !v)}
            className="text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1.5"
          >
            {voiceFeedback ? <Volume2 size={14} className="text-cyan-400" /> : <VolumeX size={14} />}
            {voiceFeedback ? 'Voice reply on' : 'Voice reply muted'}
          </button>
        }
      >
        {!voiceAvailable && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 mb-4">
            <AlertTriangle size={16} className="text-amber-400 mt-0.5 shrink-0" />
            <p className="text-sm text-amber-200 leading-relaxed">
              This browser does not support the Web Speech API. Use Chrome or Edge on desktop, or use the text input below.
            </p>
          </div>
        )}
        <div className="flex flex-col items-center py-6">
          <button
            type="button"
            onClick={voice.listening ? voice.stop : voice.start}
            disabled={!voiceAvailable}
            className={`w-28 h-28 rounded-full flex items-center justify-center transition-all duration-300 shadow-2xl ${
              voice.listening
                ? 'bg-gradient-to-br from-rose-500 to-red-600 animate-pulse-ring'
                : 'bg-gradient-to-br from-cyan-500 to-indigo-600 hover:scale-105 disabled:opacity-40'
            }`}
            aria-label={voice.listening ? 'Stop listening' : 'Start listening'}
          >
            {voice.listening ? <MicOff size={36} className="text-white" /> : <Mic size={36} className="text-white" />}
          </button>
          <p className="mt-4 text-sm font-medium text-white">
            {voice.listening ? copy.voiceListening : copy.pushToTalk}
          </p>
          {voice.listening && voice.interim && (
            <p className="mt-2 text-sm text-cyan-300 italic animate-listening">“{voice.interim}”</p>
          )}
          {voice.error && <p className="mt-2 text-xs text-rose-400 text-center max-w-md">{voice.error}</p>}
        </div>
        <div className="border-t border-white/10 pt-4">
          <p className="text-xs uppercase tracking-wider text-slate-500 font-medium mb-2 flex items-center gap-1.5">
            <Sparkles size={12} className="text-cyan-400" /> Sample phrases (speak naturally in any language)
          </p>
          <div className="flex flex-wrap gap-2">
            {phrases.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => executeIntent(phrase)}
                className="text-xs bg-slate-900/80 hover:bg-slate-800 border border-white/10 hover:border-cyan-400/50 rounded-full px-3 py-1 text-slate-300 hover:text-white transition-colors"
              >
                “{phrase}”
              </button>
            ))}
            {user.role === 'user' && (
              <>
                <button
                  type="button"
                  onClick={() => executeIntent('Thanni venum')}
                  className="text-xs bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/30 rounded-full px-3 py-1 text-cyan-200 transition-colors"
                >
                  “Thanni venum”
                </button>
                <button
                  type="button"
                  onClick={() => executeIntent('Machine odanjuduchu')}
                  className="text-xs bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/30 rounded-full px-3 py-1 text-cyan-200 transition-colors"
                >
                  “Machine odanjuduchu”
                </button>
              </>
            )}
          </div>
        </div>
        <form onSubmit={handleTextCommand} className="mt-4 flex gap-2">
          <input
            className="input-field flex-1"
            value={textCommand}
            onChange={(e) => setTextCommand(e.target.value)}
            placeholder='Try English, Tamil, or Tanglish — e.g. "Thanni venum", "உதவி", "Volume up"'
          />
          <button type="submit" className="btn-primary" disabled={!textCommand.trim()}>
            <Send size={15} /> Run
          </button>
        </form>
      </SectionCard>

      {showCommandLog && (
        <SectionCard title="NLU Predictions & Recognized Commands" icon={Keyboard}>
          {commandLog.length === 0 ? (
            <EmptyState icon={Mic} text="No commands yet — speak, click a phrase, or type one above." />
          ) : (
            <ul className="space-y-2.5">
              {commandLog.map((c) => (
                <li key={c.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-slate-900/60 p-3">
                  {c.status === 'sent' ? (
                    <CheckCircle2 size={16} className="text-emerald-400 mt-0.5 shrink-0" />
                  ) : c.status === 'failed' ? (
                    <AlertTriangle size={16} className="text-rose-400 mt-0.5 shrink-0" />
                  ) : (
                    <Radio size={16} className="text-slate-500 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm text-white truncate">“{c.heard}”</p>
                    <p className="text-xs text-slate-400">
                      {c.label}
                      {c.detail && ` · ${c.detail}`}
                    </p>
                  </div>
                  <span className="ml-auto text-xs text-slate-600 shrink-0">{timeAgo(c.time)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      <SectionCard
        title="Windows Device Volume"
        icon={MonitorSpeaker}
        action={
          <button
            type="button"
            onClick={loadDeviceCommands}
            className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
          >
            <RefreshCw size={12} className={loadingCommands ? 'animate-spin' : ''} /> Sync status
          </button>
        }
      >
        <p className="text-sm text-slate-400 mb-4">
          Sends <code className="text-cyan-300">VOLUME_UP</code> or{' '}
          <code className="text-cyan-300">VOLUME_DOWN</code> to your registered Windows device running{' '}
          <code className="text-slate-300">python-agent/agent.py</code>.
        </p>

        {allowDeviceIdEdit && (
          <div className="mb-4">
            <label className="block text-xs font-medium text-slate-400 mb-1">Target Device ID</label>
            <input
              className="input-field max-w-xs"
              value={targetDeviceId}
              onChange={(e) => setTargetDeviceId(e.target.value)}
              placeholder={DEFAULT_DEVICE_ID}
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn-secondary !py-4 flex-col gap-1.5" onClick={() => handleVolume('VOLUME_UP')}>
            <Volume2 size={22} className="text-cyan-400" /> Volume Up
          </button>
          <button type="button" className="btn-secondary !py-4 flex-col gap-1.5" onClick={() => handleVolume('VOLUME_DOWN')}>
            <Volume1 size={22} className="text-cyan-400" /> Volume Down
          </button>
        </div>

        {deviceCommands.length > 0 && (
          <div className="mt-4 pt-4 border-t border-white/10">
            <p className="text-xs uppercase tracking-wider text-slate-500 font-medium mb-2.5">
              Recent Device Queue
            </p>
            <ul className="space-y-2">
              {deviceCommands.slice(0, 5).map((cmd) => (
                <li
                  key={cmd.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/50 px-3 py-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {cmd.status === 'completed' ? (
                      <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    ) : cmd.status === 'failed' ? (
                      <XCircle size={14} className="text-rose-400 shrink-0" />
                    ) : (
                      <Clock size={14} className="text-amber-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white">{cmd.command_type}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {timeAgo(cmd.created_at)}
                        {cmd.result_note ? ` · ${cmd.result_note}` : ''}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={cmd.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
