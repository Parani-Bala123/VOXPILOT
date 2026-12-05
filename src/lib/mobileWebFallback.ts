import { useEffect, useState } from 'react';
import type { AccessibilityAction } from './commands';
import { sanitizeFolderName } from './commands';
import { setAppSpeechVolume } from './useVoice';

export interface MobileWebState {
  brightness: number; // 30..100 (in-app screen dimmer)
  volume: number;     // 0..100 (in-app speech/chime gain)
  folders: string[];
}

const FOLDERS_STORAGE_KEY = 'voxact_mobile_folders';

function loadInitialFolders(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FOLDERS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

let state: MobileWebState = {
  brightness: 100,
  volume: 85,
  folders: loadInitialFolders(),
};

const listeners = new Set<(s: MobileWebState) => void>();

function emit() {
  for (const fn of listeners) fn({ ...state });
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export function getMobileWebState(): MobileWebState {
  return { ...state };
}

export function useMobileWebState(): MobileWebState {
  const [snap, setSnap] = useState<MobileWebState>(() => getMobileWebState());
  useEffect(() => {
    listeners.add(setSnap);
    return () => {
      listeners.delete(setSnap);
    };
  }, []);
  return snap;
}

export interface MobileActionCallbacks {
  onNextTab?: () => void;
  onPrevTab?: () => void;
  onCloseTab?: () => void;
}

export function applyMobileWebAction(
  action: AccessibilityAction,
  folderName?: string,
  callbacks?: MobileActionCallbacks,
): { ok: boolean; message: string; brightnessPercent?: number; volumePercent?: number } {
  if (action === 'BRIGHTNESS_UP') {
    state = { ...state, brightness: Math.min(100, state.brightness + 15) };
    emit();
    return {
      ok: true,
      brightnessPercent: state.brightness,
      message: `Mobile web brightness set to ${state.brightness}%`,
    };
  }
  if (action === 'BRIGHTNESS_DOWN') {
    state = { ...state, brightness: Math.max(30, state.brightness - 15) };
    emit();
    return {
      ok: true,
      brightnessPercent: state.brightness,
      message: `Mobile web brightness set to ${state.brightness}%`,
    };
  }
  if (action === 'VOLUME_UP') {
    state = { ...state, volume: Math.min(100, state.volume + 15) };
    setAppSpeechVolume(state.volume / 100);
    emit();
    return {
      ok: true,
      volumePercent: state.volume,
      message: `Mobile app audio volume set to ${state.volume}%`,
    };
  }
  if (action === 'VOLUME_DOWN') {
    state = { ...state, volume: Math.max(0, state.volume - 15) };
    setAppSpeechVolume(state.volume / 100);
    emit();
    return {
      ok: true,
      volumePercent: state.volume,
      message: `Mobile app audio volume set to ${state.volume}%`,
    };
  }
  if (action === 'NEXT_TAB') {
    callbacks?.onNextTab?.();
    return { ok: true, message: 'Switched to next tab in mobile web view' };
  }
  if (action === 'PREV_TAB') {
    callbacks?.onPrevTab?.();
    return { ok: true, message: 'Switched to previous tab in mobile web view' };
  }
  if (action === 'CLOSE_TAB') {
    callbacks?.onCloseTab?.();
    return { ok: true, message: 'Closed active view / pop-out tab' };
  }
  if (action === 'CREATE_FOLDER') {
    const clean = sanitizeFolderName(folderName ?? '');
    const nextFolders = Array.from(new Set([clean, ...state.folders])).slice(0, 12);
    state = { ...state, folders: nextFolders };
    try {
      window.localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(nextFolders));
    } catch {
      // ignore storage quota errors
    }
    emit();
    return { ok: true, message: `Saved workspace folder "${clean}" in mobile web` };
  }
  return { ok: false, message: `Unsupported mobile action: ${action}` };
}
