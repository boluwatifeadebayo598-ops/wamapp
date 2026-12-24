import { Alert, DeviceEventEmitter, Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import Constants from 'expo-constants';
import type { CallKind } from './calls';

/**
 * Native WebRTC loader + permission + audio-route helpers.
 *
 * react-native-webrtc is a native module: it is NOT available in Expo Go, only in a development /
 * preview / production build made with EAS. It is required lazily inside try/catch (Metro treats a
 * require inside try/catch as optional), so Expo Go keeps working and just reports the limitation.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
export type RtcModule = {
  RTCPeerConnection: any;
  RTCIceCandidate: any;
  RTCSessionDescription: any;
  RTCView: any;
  MediaStream: any;
  mediaDevices: {
    getUserMedia: (c: { audio?: boolean | object; video?: boolean | object }) => Promise<any>;
  };
};

let cachedRtc: RtcModule | null | undefined;

export function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}

/** The react-native-webrtc module, or null when this build does not contain it (Expo Go / web). */
export function getRtc(): RtcModule | null {
  if (cachedRtc !== undefined) return cachedRtc;
  if (isExpoGo() || Platform.OS === 'web') {
    cachedRtc = null;
    return null;
  }
  try {
    const mod = require('react-native-webrtc') as RtcModule;
    cachedRtc =
      mod?.RTCPeerConnection && typeof mod?.mediaDevices?.getUserMedia === 'function' ? mod : null;
  } catch {
    cachedRtc = null;
  }
  return cachedRtc;
}

export function webRtcAvailabilityMessage(): string {
  if (isExpoGo()) {
    return (
      'Ringing and call status work in Expo Go, but voice and video need an EAS build '
      + '(development, preview or production) that includes react-native-webrtc.'
    );
  }
  if (!getRtc()) {
    return 'This build does not include the calling engine (react-native-webrtc). Rebuild the app with EAS.';
  }
  return '';
}

export type IceServer = { urls: string | string[]; username?: string; credential?: string };

/**
 * Split a comma / space / newline separated list of TURN urls and keep only valid schemes
 * (turn:, turns:, stun:, stuns:). Examples that all work in EXPO_PUBLIC_TURN_URL:
 *   turn:global.relay.metered.ca:80
 *   turn:global.relay.metered.ca:80,turn:global.relay.metered.ca:80?transport=tcp,turns:global.relay.metered.ca:443?transport=tcp
 */
export function parseTurnUrls(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\s;]+/)) {
    const u = part.trim().replace(/^["']|["']$/g, '');
    if (!u) continue;
    if (!/^(turns?|stuns?):/i.test(u)) continue; // ignore typos like a bare hostname
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

/** ICE servers: public STUN by default; add your own TURN (strongly recommended) via env. */
export function getIceServers(): IceServer[] {
  const servers: IceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  const urls = parseTurnUrls(process.env.EXPO_PUBLIC_TURN_URL);
  if (urls.length) {
    const username = (process.env.EXPO_PUBLIC_TURN_USERNAME || '').trim() || undefined;
    const credential = (process.env.EXPO_PUBLIC_TURN_CREDENTIAL || '').trim() || undefined;
    // stun: entries in the TURN list don't take credentials; keep them in the same entry (harmless).
    servers.push({ urls, username, credential });
  }
  return servers;
}

export function hasTurnConfigured(): boolean {
  return parseTurnUrls(process.env.EXPO_PUBLIC_TURN_URL).some((u) => /^turns?:/i.test(u));
}

export type CallPermissionResult = {
  micGranted: boolean;
  camGranted: boolean;
  /** Android "don't ask again" / iOS denied: only Settings can fix it. */
  blocked: boolean;
};

/** Ask for microphone (and camera for video) up front, so the prompt never appears mid-call. */
export async function ensureCallPermissions(kind: CallKind): Promise<CallPermissionResult> {
  if (Platform.OS === 'android') {
    const wanted = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
    if (kind === 'video') wanted.push(PermissionsAndroid.PERMISSIONS.CAMERA);
    // Android 12+: Bluetooth headsets need BLUETOOTH_CONNECT at runtime. Optional: a "no" never blocks the call.
    const btPerm = (PermissionsAndroid.PERMISSIONS as Record<string, string | undefined>).BLUETOOTH_CONNECT;
    if (btPerm && Number(Platform.Version) >= 31) {
      try {
        await PermissionsAndroid.request(btPerm as never);
      } catch {
        /* optional */
      }
    }
    const res = await PermissionsAndroid.requestMultiple(wanted);
    const mic = res[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === 'granted';
    const cam =
      kind !== 'video' || res[PermissionsAndroid.PERMISSIONS.CAMERA] === 'granted';
    const blocked = Object.values(res).some((v) => v === 'never_ask_again');
    return { micGranted: mic, camGranted: cam, blocked };
  }
  // iOS: the system prompt is shown by getUserMedia the first time; Info.plist strings are in app.json.
  return { micGranted: true, camGranted: true, blocked: false };
}

export function alertPermissionNeeded(kind: CallKind, blocked: boolean): void {
  Alert.alert(
    kind === 'video' ? 'Microphone / camera needed' : 'Microphone needed',
    blocked
      ? 'Permission was turned off. Open Settings, allow it for Wamapp, then try the call again.'
      : 'Wamapp needs the microphone to take part in a call.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open Settings', onPress: () => void Linking.openSettings() },
    ],
  );
}

export function alertMediaFailure(error: string | null | undefined): void {
  if (!error) return;
  Alert.alert('Call', error);
}

/**
 * Speaker / earpiece / Bluetooth routing and the proximity sensor come from react-native-incall-manager.
 * It is a NATIVE module: not in Expo Go (and not on web). We check NativeModules before requiring the JS,
 * because the package's JS reads the native module at import time. When missing, every helper becomes a
 * no-op and the speaker button is hidden, so Expo Go never crashes.
 */
type InCallManagerLike = {
  start: (o?: { media?: 'audio' | 'video'; auto?: boolean }) => void;
  stop: () => void;
  setForceSpeakerphoneOn: (on: boolean | null) => void;
  startProximitySensor?: () => void;
  stopProximitySensor?: () => void;
  chooseAudioRoute?: (route: string) => Promise<unknown>;
  setKeepScreenOn?: (on: boolean) => void;
};

let cachedInCall: InCallManagerLike | null | undefined;
export function getInCallManager(): InCallManagerLike | null {
  if (cachedInCall !== undefined) return cachedInCall;
  cachedInCall = null;
  if (isExpoGo() || Platform.OS === 'web' || !(NativeModules as Record<string, unknown>).InCallManager) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-incall-manager');
    const m = (mod?.default ?? mod) as InCallManagerLike;
    cachedInCall = m && typeof m.start === 'function' ? m : null;
  } catch {
    cachedInCall = null;
  }
  return cachedInCall;
}

export type AudioRoute = 'speaker' | 'earpiece' | 'bluetooth';

/** Apply a route. Returns false when this build has no in-call audio manager. */
export function applyAudioRoute(route: AudioRoute): boolean {
  const im = getInCallManager();
  if (!im) return false;
  try {
    if (route === 'speaker') im.setForceSpeakerphoneOn(true);
    else if (route === 'earpiece') im.setForceSpeakerphoneOn(false);
    else {
      im.setForceSpeakerphoneOn(null); // follow default routing, then ask for the Bluetooth device
      void im.chooseAudioRoute?.('BLUETOOTH')?.catch?.(() => undefined);
    }
    return true;
  } catch {
    return false;
  }
}

/** Proximity sensor (screen off near the ear): only useful for earpiece voice calls. */
export function setProximityActive(on: boolean): void {
  const im = getInCallManager();
  if (!im) return;
  try {
    if (on) im.startProximitySensor?.();
    else im.stopProximitySensor?.();
  } catch {
    /* optional */
  }
}

export type AudioDevices = { bluetooth: boolean; wired: boolean };

/**
 * Listen for headset changes. Android reports the available routes ('onAudioDeviceChanged');
 * both platforms report a wired headset ('WiredHeadset'). Bluetooth detection is Android-only
 * here; on iOS the system routes to a connected Bluetooth headset by itself.
 */
export function subscribeAudioDevices(cb: (d: AudioDevices) => void): () => void {
  if (!getInCallManager()) return () => undefined;
  const state: AudioDevices = { bluetooth: false, wired: false };
  const subs = [
    DeviceEventEmitter.addListener('onAudioDeviceChanged', (data: unknown) => {
      try {
        const raw = (data as { availableAudioDeviceList?: string } | null)?.availableAudioDeviceList;
        const list: string[] = typeof raw === 'string' ? JSON.parse(raw) : [];
        state.bluetooth = list.includes('BLUETOOTH');
        state.wired = list.includes('WIRED_HEADSET');
        cb({ ...state });
      } catch {
        /* ignore malformed event */
      }
    }),
    DeviceEventEmitter.addListener('WiredHeadset', (data: unknown) => {
      state.wired = Boolean((data as { isPlugged?: boolean } | null)?.isPlugged);
      cb({ ...state });
    }),
  ];
  return () => subs.forEach((x) => x.remove());
}
