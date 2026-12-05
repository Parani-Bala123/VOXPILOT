import { useCallback, useEffect, useRef, useState } from 'react';

// Browser Web Speech API — minimal typings (not in TS DOM lib for all versions).
interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternative;
  isFinal: boolean;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechRecognitionResultLike };
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  start(): void;
  stop(): void;
  abort?: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => getSpeechRecognitionCtor() !== null;

let globalTtsVolume = 1;

export function setAppSpeechVolume(volume01: number): void {
  globalTtsVolume = Math.max(0, Math.min(1, volume01));
}

export function speakReply(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.volume = globalTtsVolume;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis errors in restricted browser contexts.
  }
}

interface UseVoiceOptions {
  lang?: string;
  continuous?: boolean;
  onFinalTranscript: (text: string) => void;
}

export function useVoice({ lang = 'en-US', continuous = true, onFinalTranscript }: UseVoiceOptions) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const manualStopRef = useRef(false);
  const latestInterimRef = useRef('');
  const deliveredFinalRef = useRef(false);
  const finalRef = useRef(onFinalTranscript);
  finalRef.current = onFinalTranscript;
  const supported = speechSupported();

  const clearError = useCallback(() => setError(null), []);

  const stop = useCallback(() => {
    manualStopRef.current = true;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.stop();
      } catch {
        rec.abort?.();
      }
    }
    const fallbackInterim = latestInterimRef.current.trim();
    if (!deliveredFinalRef.current && fallbackInterim) {
      deliveredFinalRef.current = true;
      latestInterimRef.current = '';
      finalRef.current(fallbackInterim);
    }
    setListening(false);
    setInterim('');
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice recognition is not supported in this browser. Use Chrome or Edge, or type a command below.');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort?.();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    setError(null);
    manualStopRef.current = false;
    latestInterimRef.current = '';
    deliveredFinalRef.current = false;

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = continuous;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          const text = transcript.trim();
          if (text) {
            deliveredFinalRef.current = true;
            latestInterimRef.current = '';
            finalRef.current(text);
          }
        } else {
          interimText += transcript;
        }
      }
      const cleanInterim = interimText.trim();
      latestInterimRef.current = cleanInterim;
      setInterim(cleanInterim);
    };

    recognition.onerror = (event) => {
      if (event.error === 'aborted') return;
      if (event.error === 'no-speech') {
        setError('No speech heard — verify your microphone is unmuted and selected in browser/OS settings, or type below.');
        setListening(false);
        return;
      }
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setError('Microphone permission was denied. Click the lock/mic icon in the address bar to allow mic access.');
        setListening(false);
        return;
      }
      if (event.error === 'audio-capture') {
        setError('No working microphone was detected. Connect a mic or use the text input below.');
        setListening(false);
        return;
      }
      if (event.error === 'network') {
        setError('Browser speech service network error (Chrome/Edge speech requires internet). You can type commands below.');
        setListening(false);
        return;
      }
      setError(`Voice error: ${event.error}`);
      setListening(false);
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      const leftover = latestInterimRef.current.trim();
      if (!deliveredFinalRef.current && leftover) {
        deliveredFinalRef.current = true;
        latestInterimRef.current = '';
        finalRef.current(leftover);
      }
      setListening(false);
      setInterim('');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError('Could not start voice recognition. Try again or use the text input.');
    }
  }, [continuous, lang]);

  useEffect(() => {
    return () => {
      manualStopRef.current = true;
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        try {
          rec.abort?.();
          rec.stop();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, []);

  return { supported, listening, interim, error, clearError, start, stop };
}
