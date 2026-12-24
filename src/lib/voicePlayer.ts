import { useSyncExternalStore } from 'react';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';

/**
 * ONE shared player for every voice note in the app (like WhatsApp: starting a note stops the previous one).
 *
 * Before, every voice bubble created its own native player the moment it was drawn, which pre-loaded every note in the
 * chat from the network at once. iOS refuses to start playback once too many players exist, and a long chat of voice
 * notes made all of them stay silent. Now the player is created on the first tap and its source is swapped per note.
 */

export type VoicePhase = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type VoiceSnapshot = { phase: VoicePhase; position: number; duration: number; rate: number; error?: string };

const IDLE: VoiceSnapshot = { phase: 'idle', position: 0, duration: 0, rate: 1, error: undefined };
const RATES = [1, 1.5, 2] as const;
const LOAD_TIMEOUT_MS = 20_000;

let player: AudioPlayer | null = null;
let unsubscribe: (() => void) | null = null;
let activeId: string | null = null;
let snap: VoiceSnapshot = IDLE;
let rate = 1;
let loadTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function set(next: Partial<VoiceSnapshot>) {
  snap = { ...snap, ...next, rate };
  emit();
}

function clearLoadTimer() {
  if (loadTimer) clearTimeout(loadTimer);
  loadTimer = null;
}

function onStatus(s: AudioStatus) {
  if (!activeId) return;
  if (s.didJustFinish) {
    clearLoadTimer();
    try {
      void player?.seekTo(0);
    } catch {
      /* ignore */
    }
    set({ phase: 'paused', position: 0, duration: s.duration || snap.duration });
    return;
  }
  if (s.isLoaded) clearLoadTimer();
  const phase: VoicePhase = s.playing ? 'playing' : snap.phase === 'loading' && !s.isLoaded ? 'loading' : 'paused';
  set({ phase, position: s.currentTime || 0, duration: s.duration > 0 ? s.duration : snap.duration });
}

function ensurePlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(null, { updateInterval: 200 });
    const sub = player.addListener('playbackStatusUpdate', onStatus);
    unsubscribe = () => sub.remove();
  }
  return player;
}

/** Tap on a note: play it, pause it, or resume it. Starting another note stops the current one. */
export async function toggleVoice(id: string, uri: string, knownDurationSec?: number): Promise<void> {
  const p = ensurePlayer();
  if (activeId === id && (snap.phase === 'playing' || snap.phase === 'loading')) {
    p.pause();
    clearLoadTimer();
    set({ phase: 'paused' });
    return;
  }
  if (activeId === id && snap.phase === 'paused') {
    p.setPlaybackRate(rate);
    p.play();
    set({ phase: 'playing' });
    return;
  }
  // a different note (or a retry after an error)
  try {
    p.pause();
  } catch {
    /* ignore */
  }
  activeId = id;
  snap = { phase: 'loading', position: 0, duration: knownDurationSec ?? 0, rate, error: undefined };
  emit();
  try {
    // Playback category, loud speaker, plays with the silent switch on (after recording iOS keeps the quiet earpiece route otherwise).
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, interruptionMode: 'duckOthers' });
  } catch {
    /* non-fatal */
  }
  try {
    p.replace({ uri });
    p.setPlaybackRate(rate);
    p.play();
  } catch (err) {
    fail(err instanceof Error ? err.message : 'Could not start playback');
    return;
  }
  clearLoadTimer();
  loadTimer = setTimeout(() => {
    if (activeId === id && snap.phase === 'loading') {
      try {
        p.pause();
      } catch {
        /* ignore */
      }
      fail('Could not load this voice note. Check your connection and tap to retry.');
    }
  }, LOAD_TIMEOUT_MS);
}

function fail(message: string) {
  clearLoadTimer();
  set({ phase: 'error', error: message });
}

export function seekVoice(id: string, fraction: number): void {
  if (activeId !== id || !player || snap.duration <= 0) return;
  const to = Math.max(0, Math.min(1, fraction)) * snap.duration;
  void player.seekTo(to);
  set({ position: to });
}

export function cycleVoiceRate(): void {
  rate = RATES[(RATES.indexOf(rate as (typeof RATES)[number]) + 1) % RATES.length];
  try {
    player?.setPlaybackRate(rate);
  } catch {
    /* ignore */
  }
  set({});
}

export function stopVoice(): void {
  clearLoadTimer();
  try {
    player?.pause();
  } catch {
    /* ignore */
  }
  activeId = null;
  snap = IDLE;
  emit();
}

/** Free the native player (sign-out / unmount of the whole chat tree). */
export function releaseVoicePlayer(): void {
  stopVoice();
  unsubscribe?.();
  unsubscribe = null;
  try {
    player?.remove();
  } catch {
    /* ignore */
  }
  player = null;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Live state of ONE note; other notes get the same constant "idle" object, so they never re-render on ticks. */
export function useVoiceNote(id: string): VoiceSnapshot {
  return useSyncExternalStore(
    subscribe,
    () => (activeId === id ? snap : IDLE),
    () => IDLE,
  );
}

export const VOICE_RATES = RATES;
