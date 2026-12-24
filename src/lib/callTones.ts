import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/**
 * Call tones (expo-audio, already in the app — no new native module).
 *  - ringback: what the caller hears while the other side is ringing (440+480 Hz, 2 s on / 4 s off, looped)
 *  - ringtone: loud looping ring for an incoming call while the app is open / in the background
 * Both play even when the iPhone's silent switch is on (playsInSilentMode). Only one tone at a time.
 * Ringing while the app is fully closed needs push (APNs key) and ideally VoIP push + CallKit — not set up yet.
 */

type Tone = 'ringback' | 'ringtone';

const SOURCES: Record<Tone, number> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ringback: require('../../assets/sounds/ringback.wav'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  ringtone: require('../../assets/sounds/ringtone.wav'),
};

let player: AudioPlayer | null = null;
let current: Tone | null = null;
let token = 0;

async function start(tone: Tone): Promise<void> {
  if (current === tone && player) return;
  stopTone();
  const my = ++token;
  current = tone;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      // Caller's mic (WebRTC) is already live while ringback plays: keep the play-and-record session
      // so the tone does not knock the microphone out. Incoming ringtone plays before media starts.
      allowsRecording: tone === 'ringback',
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });
  } catch {
    /* audio mode is best-effort */
  }
  if (my !== token) return; // stopped while we were setting up
  try {
    const p = createAudioPlayer(SOURCES[tone]);
    p.loop = true;
    p.volume = 1;
    player = p;
    p.play();
  } catch (err) {
    console.warn('call tone', err);
    current = null;
  }
}

export function startRingback(): void {
  void start('ringback');
}

export function startRingtone(): void {
  void start('ringtone');
}

/** Stop whatever tone is playing (safe to call any time). */
export function stopTone(tone?: Tone): void {
  if (tone && current !== tone) return;
  token++;
  current = null;
  const p = player;
  player = null;
  if (!p) return;
  try {
    p.pause();
    p.remove();
  } catch {
    /* already released */
  }
}
