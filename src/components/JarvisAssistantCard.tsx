import { useCallback, useEffect, useState } from 'react';
import { Bot, Mic, MicOff, Send, ShieldCheck, ShieldAlert, Sparkles, Loader2 } from 'lucide-react';
import type { AppUser, Role } from '@/lib/types';
import { predictWithJarvisAI, type JarvisPrediction } from '@/lib/aiPredictor';
import { useLanguage } from '@/lib/languageStore';
import { speakReply, speechSupported, useVoice } from '@/lib/useVoice';
import type { ToastApi } from '@/lib/toast';

const ROLE_ORB_STYLES: Record<Role, { ring: string; badge: string; border: string }> = {
  admin: {
    ring: 'from-rose-500 via-fuchsia-500 to-cyan-500',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
    border: 'border-rose-500/30',
  },
  user: {
    ring: 'from-emerald-400 via-teal-500 to-cyan-500',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    border: 'border-emerald-500/30',
  },
  parent: {
    ring: 'from-violet-500 via-purple-500 to-amber-400',
    badge: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
    border: 'border-violet-500/30',
  },
  child: {
    ring: 'from-sky-400 via-cyan-400 to-emerald-400',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
    border: 'border-sky-400/30',
  },
};

export function JarvisAssistantCard({
  user,
  toast,
  title = 'VOX PILOT Voice AI Assistant',
  subtitle = 'Speak naturally in English, Tamil, or Tanglish — AI predicts your intent and executes authorized actions.',
  placeholder = 'Ask Jarvis naturally — e.g. "It is too dark", "Thanni venum", "Close game", "Next browser tab"',
  examples = [],
  onExecutePrediction,
  onListeningChange,
}: {
  user: AppUser;
  toast: ToastApi;
  title?: string;
  subtitle?: string;
  placeholder?: string;
  examples?: string[];
  onExecutePrediction: (prediction: JarvisPrediction, rawText: string) => Promise<void> | void;
  onListeningChange?: (listening: boolean) => void;
}) {
  const { speechLang } = useLanguage();
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [lastPrediction, setLastPrediction] = useState<JarvisPrediction | null>(null);
  const [lastHeard, setLastHeard] = useState<string>('');
  const styles = ROLE_ORB_STYLES[user.role];

  const handleUtterance = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setLastHeard(cleaned);
      setThinking(true);
      try {
        const prediction = await predictWithJarvisAI(cleaned, user.role);
        setLastPrediction(prediction);

        if (!prediction.authorized) {
          speakReply(prediction.reply);
          toast.push('error', prediction.reply);
          return;
        }
        await onExecutePrediction(prediction, cleaned);
        speakReply(prediction.reply);
      } catch (err) {
        toast.push('error', err instanceof Error ? err.message : 'Jarvis AI could not execute that command.');
      } finally {
        setThinking(false);
      }
    },
    [onExecutePrediction, toast, user.role],
  );

  const voice = useVoice({
    lang: speechLang,
    continuous: false,
    onFinalTranscript: handleUtterance,
  });

  useEffect(() => {
    onListeningChange?.(voice.listening);
  }, [onListeningChange, voice.listening]);

  const toggleVoice = () => {
    if (voice.listening) {
      voice.stop();
    } else {
      voice.start();
    }
  };

  return (
    <div className={`card p-5 sm:p-6 relative overflow-hidden border ${styles.border} animate-fade-up`}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Animated Jarvis Orb Button */}
        <button
          type="button"
          onClick={toggleVoice}
          disabled={!speechSupported() || thinking}
          className={`relative w-20 h-20 rounded-full shrink-0 flex items-center justify-center bg-gradient-to-br ${styles.ring} p-[2px] shadow-xl transition-transform hover:scale-105 active:scale-95 disabled:opacity-50 ${
            voice.listening ? 'animate-pulse-ring' : ''
          }`}
          aria-label={voice.listening ? 'Stop Jarvis microphone' : 'Activate Jarvis microphone'}
        >
          <span className="w-full h-full rounded-full bg-slate-950/90 flex items-center justify-center">
            {thinking ? (
              <Loader2 size={28} className="text-cyan-400 animate-spin" />
            ) : voice.listening ? (
              <MicOff size={28} className="text-rose-400" />
            ) : (
              <Mic size={28} className="text-white" />
            )}
          </span>
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${styles.badge}`}>
              <Bot size={12} /> {title}
            </span>
            {lastPrediction && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 border border-white/10 text-cyan-300">
                <Sparkles size={11} />
                {lastPrediction.engine === 'local-nlu' ? 'Multilingual NLU' : `${lastPrediction.engine.toUpperCase()} AI`} ·{' '}
                {Math.round(lastPrediction.confidence * 100)}%
              </span>
            )}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">{subtitle}</p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = input.trim();
              if (!val) return;
              setInput('');
              handleUtterance(val);
            }}
            className="mt-3 flex gap-2"
          >
            <input
              className="input-field flex-1"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={placeholder}
            />
            <button type="submit" className="btn-primary shrink-0" disabled={!input.trim() || thinking}>
              {thinking ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              Ask Jarvis
            </button>
          </form>

          {voice.listening && voice.interim && (
            <p className="mt-2 text-xs text-cyan-300 italic animate-listening">Listening: “{voice.interim}”</p>
          )}
          {voice.error && <p className="mt-2 text-xs text-rose-400">{voice.error}</p>}
        </div>
      </div>

      {examples.length > 0 && (
        <div className="mt-3.5 pt-3 border-t border-white/10 flex flex-wrap gap-1.5">
          {examples.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => handleUtterance(ex)}
              className="text-[11px] bg-slate-900/80 hover:bg-slate-800 border border-white/10 hover:border-cyan-400/40 rounded-full px-2.5 py-1 text-slate-300 hover:text-white transition-colors"
            >
              “{ex}”
            </button>
          ))}
        </div>
      )}

      {lastPrediction && (
        <div
          className={`mt-3 rounded-xl border p-3 text-xs flex items-start gap-2.5 ${
            lastPrediction.authorized
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-100'
          }`}
        >
          {lastPrediction.authorized ? (
            <ShieldCheck size={16} className="text-emerald-400 mt-0.5 shrink-0" />
          ) : (
            <ShieldAlert size={16} className="text-rose-400 mt-0.5 shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              “{lastHeard}” → <span className="uppercase">{lastPrediction.intent.replace(/_/g, ' ')}</span>{' '}
              <span className="opacity-75">({lastPrediction.detectedLanguage.toUpperCase()})</span>
            </p>
            <p className="opacity-80 mt-0.5">{lastPrediction.reasoning}</p>
          </div>
        </div>
      )}
    </div>
  );
}
