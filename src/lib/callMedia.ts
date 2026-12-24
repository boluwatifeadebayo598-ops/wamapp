/* eslint-disable @typescript-eslint/no-explicit-any */
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { startCallService, stopCallService } from '../../modules/wamapp-call-service';
import { supabase } from './supabase';
import type { CallKind } from './calls';
import {
  applyAudioRoute,
  getIceServers,
  getInCallManager,
  getRtc,
  setProximityActive,
  webRtcAvailabilityMessage,
  type AudioRoute,
} from './webrtcMedia';

/**
 * Peer-to-peer WebRTC mesh for a call (every participant connects to every other participant).
 * Signalling (offer / answer / ICE) travels over a Supabase Realtime broadcast channel `call:<id>`;
 * who is in the call is decided by the database (036), this class only connects media between the
 * people it is told are `joined` (setPeers).
 *
 * Glare-free rule: of two people, the one with the smaller user id creates the offer.
 * Each client has a random session id (`sid`). If a peer comes back with a new sid (app restart,
 * network flip) the old connection is dropped and rebuilt.
 */

export type PeerLinkState = 'connecting' | 'connected' | 'reconnecting' | 'failed';

export type RemoteMedia = {
  userId: string;
  link: PeerLinkState;
  streamURL: string | null;
  hasVideo: boolean;
};

export type MediaSessionEvents = {
  onRemotes: (remotes: RemoteMedia[]) => void;
  onLocalStream: (streamURL: string | null) => void;
  /** Signalling channel health: false while the realtime socket is down. */
  onSignalling: (up: boolean) => void;
  onError: (message: string) => void;
};

type PeerEntry = {
  userId: string;
  sid: string;
  pc: any;
  initiator: boolean;
  stream: any | null;
  link: PeerLinkState;
  pendingCandidates: any[];
  remoteSet: boolean;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  restarts: number;
};

type SigMsg =
  | { from: string; to: string; sid: string; type: 'offer' | 'answer'; sdp: { type: string; sdp: string } }
  | { from: string; to: string; sid: string; type: 'candidate'; candidate: any };

function randomSid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export class CallMediaSession {
  private readonly callId: string;
  private readonly me: string;
  private readonly kind: CallKind;
  private readonly ev: MediaSessionEvents;
  private readonly sid = randomSid();
  private channel: RealtimeChannel | null = null;
  private peers = new Map<string, PeerEntry>();
  private allowed = new Set<string>();
  private present = new Map<string, string>(); // userId -> sid (from presence)
  private localStream: any | null = null;
  private stopped = false;
  private muted = false;
  private camOff: boolean;
  private usingPrivate = true;
  private joinTimer: ReturnType<typeof setTimeout> | null = null;
  private appSub: NativeEventSubscription | null = null;

  constructor(callId: string, myUserId: string, kind: CallKind, events: MediaSessionEvents) {
    this.callId = callId;
    this.me = myUserId;
    this.kind = kind;
    this.ev = events;
    this.camOff = kind !== 'video';
  }

  /** Acquire mic/camera and join the signalling channel. Resolves when local media is ready. */
  async start(): Promise<{ ok: boolean; error?: string; audioOnlyFallback?: boolean }> {
    const rtc = getRtc();
    if (!rtc) {
      return { ok: false, error: webRtcAvailabilityMessage() };
    }
    let audioOnlyFallback = false;
    try {
      this.localStream = await rtc.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video:
          this.kind === 'video'
            ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } }
            : false,
      });
    } catch (err) {
      if (this.kind === 'video') {
        // Camera refused / busy: keep the call as audio-only instead of failing it.
        try {
          this.localStream = await rtc.mediaDevices.getUserMedia({ audio: true, video: false });
          this.camOff = true;
          audioOnlyFallback = true;
        } catch (err2) {
          return { ok: false, error: this.mediaError(err2) };
        }
      } else {
        return { ok: false, error: this.mediaError(err) };
      }
    }
    this.applyEnabled();
    this.ev.onLocalStream(this.localStream?.toURL?.() ?? null);

    const im = getInCallManager();
    try {
      im?.start({ media: this.kind === 'video' ? 'video' : 'audio', auto: true });
      // Default route: loudspeaker for video, earpiece for voice (a connected headset still wins for voice).
      if (this.kind === 'video') this.setRoute('speaker');
      else setProximityActive(true);
    } catch {
      /* optional */
    }

    // Keep the call alive when the app is minimized: Android needs a foreground service for the
    // microphone (iOS uses the `audio` background mode). The camera cannot run in the background,
    // so video is paused while minimized and resumes when the app is opened again.
    startCallService('Wamapp call', 'Call in progress. Tap to return.');
    this.appSub = AppState.addEventListener('change', (s) => this.onAppState(s));

    await this.joinSignalling(true);
    return { ok: true, audioOnlyFallback };
  }

  private onAppState(state: AppStateStatus): void {
    if (this.stopped) return;
    const backgrounded = state !== 'active';
    if (!backgrounded) this.reapplyRoute();
    for (const t of this.localStream?.getVideoTracks?.() ?? []) {
      t.enabled = backgrounded ? false : !this.camOff;
    }
  }

  private mediaError(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err);
    return `Could not use the ${this.kind === 'video' ? 'camera/microphone' : 'microphone'}: ${raw}`;
  }

  private joinSignalling(preferPrivate: boolean): Promise<void> {
    return new Promise((resolve) => {
      if (this.stopped) return resolve();
      this.usingPrivate = preferPrivate;
      const channel = supabase.channel(`call:${this.callId}`, {
        config: {
          private: preferPrivate,
          broadcast: { self: false, ack: false },
          presence: { key: this.me },
        },
      });
      this.channel = channel;

      channel.on('broadcast', { event: 'sig' }, ({ payload }) => {
        void this.onSignal(payload as SigMsg);
      });
      channel.on('presence', { event: 'sync' }, () => this.syncPresence());
      channel.on('presence', { event: 'leave' }, () => this.syncPresence());

      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      channel.subscribe(async (status, err) => {
        if (this.stopped) return done();
        if (status === 'SUBSCRIBED') {
          this.ev.onSignalling(true);
          try {
            await channel.track({ sid: this.sid, at: Date.now() });
          } catch {
            /* retried on next SUBSCRIBED */
          }
          done();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.ev.onSignalling(false);
          if (status === 'CHANNEL_ERROR' && preferPrivate && !settled) {
            // Project without the 036 realtime policy: fall back to a public channel.
            console.warn('call signalling private channel refused, using public', err?.message ?? '');
            void supabase.removeChannel(channel);
            done();
            void this.joinSignalling(false).then(resolve);
          } else {
            done();
          }
        }
      });
      // Never hang the call screen on a slow socket.
      this.joinTimer = setTimeout(done, 8000);
    });
  }

  private syncPresence(): void {
    if (this.stopped || !this.channel) return;
    const state = this.channel.presenceState() as Record<string, { sid?: string }[]>;
    const now = new Map<string, string>();
    for (const [key, metas] of Object.entries(state)) {
      if (key === this.me) continue;
      const sid = metas?.[metas.length - 1]?.sid;
      if (sid) now.set(key, sid);
    }
    this.present = now;
    this.reconcile();
  }

  /** Tell the session which people the database says are inside the call. */
  setPeers(joinedUserIds: string[]): void {
    this.allowed = new Set(joinedUserIds.filter((id) => id !== this.me));
    this.reconcile();
  }

  private reconcile(): void {
    if (this.stopped) return;
    // Drop connections to people who are no longer in the call.
    for (const [id, entry] of this.peers) {
      if (!this.allowed.has(id)) this.closePeer(id, entry);
    }
    // Connect to people who are in the call and present on the signalling channel.
    for (const id of this.allowed) {
      const sid = this.present.get(id);
      if (!sid) continue;
      const existing = this.peers.get(id);
      if (existing && existing.sid !== sid) {
        this.closePeer(id, existing); // they restarted: rebuild
      }
      if (!this.peers.get(id) && this.me < id) {
        void this.createPeer(id, sid, true);
      }
    }
    this.emitRemotes();
  }

  private async createPeer(userId: string, sid: string, initiator: boolean): Promise<PeerEntry | null> {
    const rtc = getRtc();
    if (!rtc || this.stopped) return null;
    const pc = new rtc.RTCPeerConnection({ iceServers: getIceServers(), bundlePolicy: 'max-bundle', iceCandidatePoolSize: 2 } as any);
    const entry: PeerEntry = {
      userId,
      sid,
      pc,
      initiator,
      stream: null,
      link: 'connecting',
      pendingCandidates: [],
      remoteSet: false,
      disconnectTimer: null,
      restarts: 0,
    };
    this.peers.set(userId, entry);

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) pc.addTrack(track, this.localStream);
    }
    pc.addEventListener('icecandidate', (e: any) => {
      if (e?.candidate) {
        void this.send({ from: this.me, to: userId, sid: this.sid, type: 'candidate', candidate: e.candidate });
      }
    });
    pc.addEventListener('track', (e: any) => {
      const stream = e?.streams?.[0];
      if (stream) {
        entry.stream = stream;
        this.emitRemotes();
      }
    });
    const onState = () => this.onConnectionState(entry);
    pc.addEventListener('iceconnectionstatechange', onState);
    pc.addEventListener('connectionstatechange', onState);

    if (initiator) {
      await this.makeOffer(entry, false);
    }
    return entry;
  }

  private async makeOffer(entry: PeerEntry, iceRestart: boolean): Promise<void> {
    try {
      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: this.kind === 'video',
        iceRestart,
      });
      await entry.pc.setLocalDescription(offer);
      await this.send({
        from: this.me,
        to: entry.userId,
        sid: this.sid,
        type: 'offer',
        sdp: { type: offer.type, sdp: offer.sdp },
      });
    } catch (err) {
      console.warn('makeOffer', err);
      this.setLink(entry, 'failed');
    }
  }

  private async onSignal(msg: SigMsg): Promise<void> {
    if (this.stopped || !msg || msg.to !== this.me || msg.from === this.me) return;
    if (!this.allowed.has(msg.from)) {
      // Signal from someone we have not learned is `joined` yet (database update still in flight).
      // Accept it: the participant list will catch up and keep the connection.
      this.allowed.add(msg.from);
    }
    const rtc = getRtc();
    if (!rtc) return;

    let entry = this.peers.get(msg.from);
    if (entry && entry.sid !== msg.sid) {
      this.closePeer(msg.from, entry);
      entry = undefined;
    }

    if (msg.type === 'offer') {
      if (!entry) entry = (await this.createPeer(msg.from, msg.sid, false)) ?? undefined;
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription(new rtc.RTCSessionDescription(msg.sdp));
        entry.remoteSet = true;
        await this.flushCandidates(entry);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        await this.send({
          from: this.me,
          to: msg.from,
          sid: this.sid,
          type: 'answer',
          sdp: { type: answer.type, sdp: answer.sdp },
        });
      } catch (err) {
        console.warn('handle offer', err);
        this.setLink(entry, 'failed');
      }
    } else if (msg.type === 'answer') {
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription(new rtc.RTCSessionDescription(msg.sdp));
        entry.remoteSet = true;
        await this.flushCandidates(entry);
      } catch (err) {
        console.warn('handle answer', err);
      }
    } else if (msg.type === 'candidate') {
      if (!entry) return;
      if (!entry.remoteSet) {
        entry.pendingCandidates.push(msg.candidate);
        return;
      }
      try {
        await entry.pc.addIceCandidate(new rtc.RTCIceCandidate(msg.candidate));
      } catch {
        /* stale candidate after restart */
      }
    }
  }

  private async flushCandidates(entry: PeerEntry): Promise<void> {
    const rtc = getRtc();
    if (!rtc) return;
    const list = entry.pendingCandidates.splice(0);
    for (const c of list) {
      try {
        await entry.pc.addIceCandidate(new rtc.RTCIceCandidate(c));
      } catch {
        /* ignore */
      }
    }
  }

  private onConnectionState(entry: PeerEntry): void {
    if (this.stopped) return;
    const ice: string = entry.pc.iceConnectionState;
    if (ice === 'connected' || ice === 'completed') {
      if (entry.disconnectTimer) clearTimeout(entry.disconnectTimer);
      entry.disconnectTimer = null;
      entry.restarts = 0;
      this.setLink(entry, 'connected');
      this.reapplyRoute();
    } else if (ice === 'disconnected') {
      this.setLink(entry, 'reconnecting');
      if (!entry.disconnectTimer) {
        // Network blip: give ICE 4 s to recover by itself, then restart it.
        entry.disconnectTimer = setTimeout(() => {
          entry.disconnectTimer = null;
          void this.restartIce(entry);
        }, 4000);
      }
    } else if (ice === 'failed') {
      this.setLink(entry, 'reconnecting');
      void this.restartIce(entry);
    }
  }

  private async restartIce(entry: PeerEntry): Promise<void> {
    if (this.stopped || this.peers.get(entry.userId) !== entry) return;
    entry.restarts += 1;
    if (entry.restarts > 6) {
      this.setLink(entry, 'failed');
      return;
    }
    if (entry.initiator) {
      await this.makeOffer(entry, true);
    } else {
      // Only the initiator can restart ICE; if it is still present it will. Otherwise rebuild on its next offer.
      this.setLink(entry, 'reconnecting');
    }
    // Keep trying while the call is alive.
    setTimeout(() => {
      if (!this.stopped && this.peers.get(entry.userId) === entry && entry.link !== 'connected') {
        void this.restartIce(entry);
      }
    }, 8000);
  }

  private setLink(entry: PeerEntry, link: PeerLinkState): void {
    if (entry.link === link) return;
    entry.link = link;
    this.emitRemotes();
  }

  private closePeer(userId: string, entry: PeerEntry): void {
    if (entry.disconnectTimer) clearTimeout(entry.disconnectTimer);
    try {
      entry.pc.close();
    } catch {
      /* ignore */
    }
    this.peers.delete(userId);
    this.emitRemotes();
  }

  private emitRemotes(): void {
    const list: RemoteMedia[] = [];
    for (const e of this.peers.values()) {
      let hasVideo = false;
      try {
        hasVideo = (e.stream?.getVideoTracks?.() ?? []).some((t: any) => t.enabled !== false && t.readyState !== 'ended');
      } catch {
        hasVideo = false;
      }
      list.push({
        userId: e.userId,
        link: e.link,
        streamURL: e.stream?.toURL?.() ?? null,
        hasVideo,
      });
    }
    this.ev.onRemotes(list);
    this.reapplyRoute();
  }

  private async send(msg: SigMsg): Promise<void> {
    const ch = this.channel;
    if (!ch || this.stopped) return;
    try {
      await ch.send({ type: 'broadcast', event: 'sig', payload: msg });
    } catch (err) {
      console.warn('signal send', err);
    }
  }

  private applyEnabled(): void {
    if (!this.localStream) return;
    for (const t of this.localStream.getAudioTracks?.() ?? []) t.enabled = !this.muted;
    for (const t of this.localStream.getVideoTracks?.() ?? []) t.enabled = !this.camOff;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyEnabled();
  }

  setCameraOff(off: boolean): void {
    this.camOff = off;
    this.applyEnabled();
  }

  get hasLocalVideo(): boolean {
    return Boolean(this.localStream?.getVideoTracks?.().length);
  }

  switchCamera(): void {
    try {
      const track = this.localStream?.getVideoTracks?.()[0];
      track?._switchCamera?.();
    } catch {
      /* ignore */
    }
  }

  /** Switch the audio route. Returns false when this build has no in-call audio manager (Expo Go). */
  /** The route the person chose (null = never chosen, leave the system default). */
  private wantedRoute: AudioRoute | null = null;
  private routeTimers: ReturnType<typeof setTimeout>[] = [];

  /**
   * The phone's audio system can reset the route to the earpiece when the other person's audio starts or the
   * connection settles, which made "Speaker on" almost silent. Re-apply the chosen route a few times around then.
   */
  private reapplyRoute(): void {
    const r = this.wantedRoute;
    if (!r || this.stopped) return;
    applyAudioRoute(r);
    for (const t of this.routeTimers) clearTimeout(t);
    this.routeTimers = [400, 1200, 3000].map((ms) =>
      setTimeout(() => {
        if (!this.stopped && this.wantedRoute) applyAudioRoute(this.wantedRoute);
      }, ms),
    );
  }

  setRoute(route: AudioRoute): boolean {
    this.wantedRoute = route;
    const ok = applyAudioRoute(route);
    // Proximity (screen off at the ear) only for voice calls held at the ear; never during video or loudspeaker.
    setProximityActive(ok && this.kind === 'voice' && route === 'earpiece');
    return ok;
  }

  setSpeaker(on: boolean): boolean {
    return this.setRoute(on ? 'speaker' : 'earpiece');
  }

  /** After the realtime socket came back: make sure we are announced again. */
  async refreshPresence(): Promise<void> {
    try {
      await this.channel?.track({ sid: this.sid, at: Date.now() });
    } catch {
      /* ignore */
    }
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.joinTimer) clearTimeout(this.joinTimer);
    for (const t of this.routeTimers) clearTimeout(t);
    for (const [id, e] of [...this.peers]) this.closePeer(id, e);
    try {
      for (const t of this.localStream?.getTracks?.() ?? []) t.stop();
    } catch {
      /* ignore */
    }
    this.localStream = null;
    this.appSub?.remove();
    this.appSub = null;
    stopCallService();
    try {
      setProximityActive(false);
      getInCallManager()?.stop();
    } catch {
      /* ignore */
    }
    if (this.channel) {
      void this.channel.untrack().catch(() => undefined);
      void supabase.removeChannel(this.channel);
      this.channel = null;
    }
    this.ev.onLocalStream(null);
  }
}
