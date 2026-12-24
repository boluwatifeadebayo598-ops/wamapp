import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { startRingback, startRingtone, stopTone } from '../lib/callTones';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  acceptCall,
  callHeartbeat,
  declineCall,
  endCallForAll,
  fetchCallState,
  leaveCall,
  subscribeCall,
  type CallKind,
  type CallParticipant,
  type CallSnapshot,
  type InviteResult,
  type InvitablePerson,
} from '../lib/calls';
import { CallMediaSession, type RemoteMedia } from '../lib/callMedia';
import {
  alertMediaFailure,
  alertPermissionNeeded,
  ensureCallPermissions,
  getInCallManager,
  getRtc,
  hasTurnConfigured,
  subscribeAudioDevices,
  webRtcAvailabilityMessage,
  type AudioDevices,
} from '../lib/webrtcMedia';
import { getAuthUserId } from '../lib/session';
import { colors, font, radius } from '../theme/tokens';
import { CallPeoplePicker } from './CallPeoplePicker';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

type Props = {
  callId: string;
  channelId?: string;
  /** Shown until the call state loads. */
  channelTitle: string;
  kind: CallKind;
  /** Kept for route compatibility; the real role comes from the database (my participant state). */
  role?: 'caller' | 'callee';
  usedLive?: boolean;
  onClose: () => void;
  /** Shrink the call to the floating "return to call" bar; the call keeps running. */
  onMinimize?: () => void;
};

const HEARTBEAT_MS = 10_000;
const OPEN = new Set(['ringing', 'active']);

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .map((s) => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?'
  );
}

function stateLabel(p: CallParticipant, link: RemoteMedia | undefined, mediaPossible: boolean): string {
  switch (p.state) {
    case 'ringing':
      return 'Ringing…';
    case 'declined':
      return 'Declined';
    case 'missed':
      return 'No answer';
    case 'busy':
      return 'Busy on another call';
    case 'left':
      return 'Left';
    case 'joined':
      if (!mediaPossible) return 'In the call';
      if (!link) return 'Connecting…';
      if (link.link === 'connected') return 'Connected';
      if (link.link === 'failed') return 'Connection failed';
      return link.link === 'reconnecting' ? 'Reconnecting…' : 'Connecting…';
  }
}

export function CallSessionView({ callId, channelTitle, kind: kindProp, onClose, onMinimize }: Props) {
  const topInset = useSafeAreaInsets().top;
  const [snap, setSnap] = useState<CallSnapshot | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(kindProp !== 'video');
  const [speakerOn, setSpeakerOn] = useState(kindProp === 'video');
  const [btRoute, setBtRoute] = useState(false);
  const [devices, setDevices] = useState<AudioDevices>({ bluetooth: false, wired: false });
  const [remotes, setRemotes] = useState<RemoteMedia[]>([]);
  const [localURL, setLocalURL] = useState<string | null>(null);
  const [mediaNote, setMediaNote] = useState<string | null>(null);
  const [signalUp, setSignalUp] = useState(true);
  const [hbFailures, setHbFailures] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const mediaRef = useRef<CallMediaSession | null>(null);
  const mediaStarting = useRef(false);
  const leftRef = useRef(false);
  const closedRef = useRef(false);
  const rejoinTries = useRef(0);
  const snapRef = useRef<CallSnapshot | null>(null);
  snapRef.current = snap;

  const call = snap?.call;
  const kind: CallKind = call?.kind ?? kindProp;
  const isVideo = kind === 'video';
  const myState = snap?.myState ?? null;
  const callOpen = call ? OPEN.has(call.status) : true;
  // Audible tones (no ringback in a company General call: nobody is rung, people join from the banner): ringback for the caller while nobody has answered; ringtone when I am being rung.
  const toneMode: 'ringback' | 'ringtone' | null =
    call && callOpen && myState === 'joined' && call.status === 'ringing' && call.channelKind !== 'general'
      ? 'ringback'
      : callOpen && myState === 'ringing'
        ? 'ringtone'
        : null;
  useEffect(() => {
    if (toneMode === 'ringback') startRingback();
    else if (toneMode === 'ringtone') startRingtone();
    else stopTone();
  }, [toneMode]);
  useEffect(() => () => stopTone(), []);
  const mediaPossible = Boolean(getRtc());

  const close = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    mediaRef.current?.stop();
    mediaRef.current = null;
    onClose();
  }, [onClose]);

  const applySnapshot = useCallback(
    (next: CallSnapshot) => {
      setSnap(next);
      setLoadError(null);
      const joined = next.participants.filter((p) => p.state === 'joined').map((p) => p.userId);
      mediaRef.current?.setPeers(joined);
      if (!OPEN.has(next.call.status) && !closedRef.current) {
        mediaRef.current?.stop();
        mediaRef.current = null;
        setTimeout(close, 1400);
      }
    },
    [close],
  );

  const refresh = useCallback(async () => {
    const next = await fetchCallState(callId);
    if (next) applySnapshot(next);
    else if (!snapRef.current) setLoadError('Call not found or already ended. Go back and try again.');
  }, [callId, applySnapshot]);

  // Start the media engine once I am inside the call.
  const startMedia = useCallback(async () => {
    if (mediaRef.current || mediaStarting.current || leftRef.current) return;
    const uid = await getAuthUserId();
    if (!uid) return;
    mediaStarting.current = true;
    try {
      const perms = await ensureCallPermissions(kind);
      if (!perms.micGranted) {
        setMediaNote('Microphone permission is off — others cannot hear you.');
        alertPermissionNeeded(kind, perms.blocked);
        return;
      }
      if (!perms.camGranted) setCamOff(true);
      const session = new CallMediaSession(callId, uid, kind, {
        onRemotes: setRemotes,
        onLocalStream: setLocalURL,
        onSignalling: (up) => {
          setSignalUp(up);
          if (up) void session.refreshPresence();
        },
        onError: (m) => setMediaNote(m),
      });
      const res = await session.start();
      if (leftRef.current) {
        session.stop();
        return;
      }
      if (!res.ok) {
        setMediaNote(res.error ?? 'Could not start call audio.');
        if (res.error?.startsWith('Could not use')) alertMediaFailure(res.error);
        return;
      }
      if (res.audioOnlyFallback) {
        setCamOff(true);
        setMediaNote('Camera unavailable — continuing with audio only.');
      }
      mediaRef.current = session;
      const joined = (snapRef.current?.participants ?? [])
        .filter((p) => p.state === 'joined')
        .map((p) => p.userId);
      session.setPeers(joined);
      session.setMuted(false);
    } finally {
      mediaStarting.current = false;
    }
  }, [callId, kind]);

  // Initial load.
  useEffect(() => {
    let alive = true;
    void (async () => {
      setMe(await getAuthUserId());
      const next = await fetchCallState(callId);
      if (!alive) return;
      if (!next) {
        setLoadError('Call not found or already ended. Go back and try again.');
        return;
      }
      applySnapshot(next);
    })();
    return () => {
      alive = false;
    };
  }, [callId, applySnapshot]);

  // Realtime: any change to the call or its people re-reads the state (debounced).
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const sub = subscribeCall(callId, () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => void refresh(), 200);
    });
    return () => {
      if (t) clearTimeout(t);
      sub.unsubscribe();
    };
  }, [callId, refresh]);

  // Once I am joined, start media.
  useEffect(() => {
    if (myState === 'joined' && callOpen) void startMedia();
  }, [myState, callOpen, startMedia]);

  // Heartbeat: keeps me "in the call" on the server, sweeps stale calls, detects network loss.
  useEffect(() => {
    if (myState !== 'joined' && myState !== 'left') return;
    let alive = true;
    const beat = async () => {
      const next = await callHeartbeat(callId);
      if (!alive) return;
      if (!next) {
        setHbFailures((n) => n + 1);
        return;
      }
      setHbFailures(0);
      applySnapshot(next);
    };
    const id = setInterval(() => void beat(), HEARTBEAT_MS);
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void beat();
    });
    return () => {
      alive = false;
      clearInterval(id);
      appSub.remove();
    };
  }, [callId, myState, applySnapshot]);

  // The server marked me "left" after a long network drop but the call is still running: rejoin automatically.
  useEffect(() => {
    if (myState !== 'left' || !callOpen || leftRef.current || busy) return;
    if (rejoinTries.current >= 3) return;
    rejoinTries.current += 1;
    void acceptCall(callId).then((res) => {
      if (res.ok) {
        rejoinTries.current = 0;
        setNotice('You were reconnected to the call.');
        void refresh();
      }
    });
  }, [myState, callOpen, callId, busy, refresh]);

  // Timer.
  useEffect(() => {
    if (call?.status !== 'active') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [call?.status]);

  // The call now lives in the global ActiveCallHost, so this only unmounts when the call is closed/left.
  useEffect(() => {
    return () => {
      mediaRef.current?.stop();
      mediaRef.current = null;
      if (!leftRef.current) {
        leftRef.current = true;
        void leaveCall(callId);
      }
    };
  }, [callId]);

  const names = useMemo(() => {
    const m = new Map<string, CallParticipant>();
    for (const p of snap?.participants ?? []) m.set(p.userId, p);
    return m;
  }, [snap]);

  const others = useMemo(
    () => (snap?.participants ?? []).filter((p) => p.userId !== me),
    [snap, me],
  );
  const joinedOthers = others.filter((p) => p.state === 'joined');
  const remoteById = useMemo(() => new Map(remotes.map((r) => [r.userId, r])), [remotes]);

  const title = useMemo(() => {
    if (!call) return channelTitle;
    if (call.channelKind === 'dm') {
      const n = others.map((p) => p.name).join(', ');
      return n || channelTitle;
    }
    return call.channelName?.trim() || channelTitle;
  }, [call, others, channelTitle]);

  const onAccept = () => {
    if (busy) return;
    setBusy(true);
    void (async () => {
      const perms = await ensureCallPermissions(kind);
      if (!perms.micGranted) {
        setBusy(false);
        alertPermissionNeeded(kind, perms.blocked);
        return;
      }
      const res = await acceptCall(callId);
      setBusy(false);
      if (!res.ok) {
        Alert.alert('Call', res.error ?? 'Could not join the call.');
        if (res.code === 'call_ended' || res.code === 'call_full') close();
        return;
      }
      await refresh();
    })();
  };

  const onDecline = () => {
    if (busy) return;
    setBusy(true);
    leftRef.current = true;
    void declineCall(callId).then(() => {
      setBusy(false);
      close();
    });
  };

  const doLeave = () => {
    if (busy) return;
    setBusy(true);
    leftRef.current = true;
    mediaRef.current?.stop();
    mediaRef.current = null;
    void leaveCall(callId).then((res) => {
      setBusy(false);
      if (!res.ok) Alert.alert('Call', res.error ?? 'Could not update the call.');
      close();
    });
  };

  const doEndAll = () => {
    if (busy) return;
    setBusy(true);
    leftRef.current = true;
    mediaRef.current?.stop();
    mediaRef.current = null;
    void endCallForAll(callId).then((res) => {
      setBusy(false);
      if (!res.ok) Alert.alert('Call', res.error ?? 'Could not end the call.');
      close();
    });
  };

  const onEndPress = useCallback(() => {
    const iStarted = call?.callerId === me;
    if (iStarted && joinedOthers.length >= 2) {
      Alert.alert('End call', 'Leave the call, or end it for everyone?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Leave call', onPress: doLeave },
        { text: 'End for everyone', style: 'destructive', onPress: doEndAll },
      ]);
      return;
    }
    doLeave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call?.callerId, me, joinedOthers.length, busy]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (myState === 'ringing') onDecline();
      else if (onMinimize) onMinimize();
      else onEndPress();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myState, onEndPress, onMinimize]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    mediaRef.current?.setMuted(next);
  };
  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    mediaRef.current?.setCameraOff(next);
  };
  const toggleSpeaker = () => {
    const next = !speakerOn;
    if (mediaRef.current?.setSpeaker(next)) {
      setSpeakerOn(next);
      setBtRoute(false);
    }
  };
  const chooseBluetooth = () => {
    if (mediaRef.current?.setRoute('bluetooth')) {
      setBtRoute(true);
      setSpeakerOn(false);
    }
  };
  const speakerAvailable = Boolean(getInCallManager());
  useEffect(() => subscribeAudioDevices(setDevices), []);
  useEffect(() => {
    // Headset went away while it was the chosen route: fall back to the earpiece.
    if (btRoute && !devices.bluetooth) setBtRoute(false);
  }, [btRoute, devices.bluetooth]);

  const onInvited = (res: InviteResult, people: InvitablePerson[]) => {
    const nameOf = (id: string) => people.find((p) => p.userId === id)?.name ?? 'Someone';
    const parts: string[] = [];
    if (res.ringing.length) parts.push(`Ringing ${res.ringing.map(nameOf).join(', ')}`);
    if (res.busy.length) parts.push(`${res.busy.map(nameOf).join(', ')} busy on another call`);
    const full = res.skipped.filter((s) => s.reason === 'call_full').length;
    if (full) parts.push('Call is full (up to 10 people). Some people could not be added');
    const denied = res.skipped.filter((s) => s.reason === 'not_allowed').length;
    if (denied) parts.push(`${denied} not allowed`);
    setNotice(parts.join(' · ') || 'No one was added.');
    void refresh();
  };

  const subtitle = (() => {
    if (!call) return 'Connecting…';
    if (myState === 'ringing') return `Incoming ${isVideo ? 'video' : 'voice'} call`;
    switch (call.status) {
      case 'ringing':
        // a company-wide chat call rings nobody: people join from the chat when they see it
        return call.channelKind === 'general' ? 'Waiting for people to join…' : 'Calling…';
      case 'active': {
        const t = formatElapsed(call.answeredAt ? now - Date.parse(call.answeredAt) : 0);
        return `${t} · ${joinedOthers.length + 1} in call`;
      }
      case 'declined':
        return others.some((p) => p.state === 'busy') ? 'Busy on another call' : 'Declined';
      case 'missed':
        return 'No answer';
      default:
        return 'Call ended';
    }
  })();

  const netDown = hbFailures >= 2 || !signalUp;
  const mediaBanner =
    !mediaPossible && myState === 'joined'
      ? webRtcAvailabilityMessage()
      : mediaNote;
  const ringingMe = myState === 'ringing' && callOpen;

  const renderVideoTile = (p: CallParticipant) => {
    const link = remoteById.get(p.userId);
    const RTCView = getRtc()?.RTCView;
    const showVideo = Boolean(RTCView && link?.streamURL && link.hasVideo && p.state === 'joined');
    return (
      <View key={p.userId} style={styles.videoTile}>
        {showVideo && RTCView ? (
          <RTCView streamURL={link!.streamURL!} style={StyleSheet.absoluteFill} objectFit="cover" />
        ) : (
          <View style={styles.tileCenter}>
            <View style={styles.avatarMd}>
              <Avatar initials={p.initials || initialsOf(p.name)} userId={p.userId} size={44} color={colors.teal} />
            </View>
          </View>
        )}
        <View style={styles.tileLabelWrap}>
          <Text style={styles.tileName} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={styles.tileState} numberOfLines={1}>
            {stateLabel(p, link, mediaPossible)}
          </Text>
        </View>
      </View>
    );
  };

  const LocalView = getRtc()?.RTCView;

  return (
    <SafeAreaView style={[styles.root, isVideo && styles.rootVideo]} edges={['top', 'bottom']}>
      {onMinimize && myState !== 'ringing' ? (
        <Pressable
          onPress={onMinimize}
          // below the status bar / the phone's recording and call indicators, never under them
          style={[styles.minimize, { top: Math.max(topInset, 44) + 14 }]}
          hitSlop={12}
          accessibilityLabel="Minimize call"
        >
          <Icon name="back" size={26} color="#fff" />
        </Pressable>
      ) : null}
      <Text style={styles.kindLabel}>{isVideo ? 'Video call' : 'Voice call'}</Text>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <Text style={styles.sub}>{subtitle}</Text>
      {netDown ? (
        <View style={styles.netBanner}>
          <Text style={styles.netText}>Connection lost — reconnecting…</Text>
        </View>
      ) : null}
      {loadError ? <Text style={styles.loadError}>{loadError}</Text> : null}
      {notice ? (
        <Pressable onPress={() => setNotice(null)}>
          <Text style={styles.notice}>{notice}</Text>
        </Pressable>
      ) : null}
      {mediaBanner ? (
        <Text style={styles.mediaHint} numberOfLines={4}>
          {mediaBanner}
        </Text>
      ) : null}
      {mediaPossible && myState === 'joined' && !hasTurnConfigured() && joinedOthers.length > 0 ? (
        <Text style={styles.mediaHintDim}>
          Tip: no TURN relay configured — calls on some mobile networks may not connect.
        </Text>
      ) : null}

      <View style={styles.stage}>
        {isVideo && !ringingMe ? (
          <ScrollView contentContainerStyle={styles.videoGrid}>
            {others
              .filter((p) => p.state === 'joined' || p.state === 'ringing')
              .map(renderVideoTile)}
            {others.filter((p) => p.state === 'joined' || p.state === 'ringing').length === 0 ? (
              <Text style={styles.waiting}>Waiting for others…</Text>
            ) : null}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.voiceList}>
            {ringingMe ? (
              <View style={[styles.voiceOrb, styles.voiceOrbPulse]}>
                <Text style={styles.avatarLetterLg}>{(title.trim()[0] || '?').toUpperCase()}</Text>
              </View>
            ) : (
              others.map((p) => {
                const link = remoteById.get(p.userId);
                const live = p.state === 'joined';
                return (
                  <View key={p.userId} style={[styles.person, !live && { opacity: 0.7 }]}>
                    <View style={[styles.avatarMd, p.state === 'ringing' && styles.avatarRinging]}>
                      <Avatar initials={p.initials || initialsOf(p.name)} userId={p.userId} size={44} color={colors.teal} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.personName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.personState}>{stateLabel(p, link, mediaPossible)}</Text>
                    </View>
                  </View>
                );
              })
            )}
            {!ringingMe && others.length === 0 && !call ? <Text style={styles.waiting}>Connecting…</Text> : null}
          </ScrollView>
        )}

        {isVideo && !ringingMe && LocalView && localURL && !camOff ? (
          <View style={styles.selfPreview}>
            <LocalView streamURL={localURL} style={StyleSheet.absoluteFill} objectFit="cover" mirror zOrder={1} />
          </View>
        ) : null}
      </View>

      <View style={styles.controls}>
        {ringingMe ? (
          <>
            <Pressable style={[styles.ctrl, styles.decline]} onPress={onDecline} accessibilityLabel="Decline">
              <Icon name="call-end" size={26} color="#fff" />
            </Pressable>
            <Pressable style={[styles.ctrl, styles.accept]} onPress={onAccept} accessibilityLabel="Accept">
              <Icon name="phone" size={26} color="#fff" />
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              style={[styles.ctrl, styles.ctrlMuted, muted && styles.ctrlOn]}
              onPress={toggleMute}
              accessibilityLabel={muted ? 'Unmute' : 'Mute'}
            >
              <Icon name={muted ? 'mic-off' : 'mic'} size={22} color="#fff" />
            </Pressable>
            {isVideo ? (
              <>
                <Pressable
                  style={[styles.ctrl, styles.ctrlMuted, camOff && styles.ctrlOn]}
                  onPress={toggleCam}
                  accessibilityLabel={camOff ? 'Camera on' : 'Camera off'}
                >
                  <Icon name={camOff ? 'videocam-off' : 'videocam'} size={22} color="#fff" />
                </Pressable>
                <Pressable
                  style={[styles.ctrl, styles.ctrlMuted]}
                  onPress={() => mediaRef.current?.switchCamera()}
                  accessibilityLabel="Flip camera"
                >
                  <Icon name="camera-flip" size={22} color="#fff" />
                </Pressable>
              </>
            ) : null}
            {speakerAvailable ? (
              <Pressable
                style={[styles.ctrl, styles.ctrlMuted, speakerOn && styles.ctrlOn]}
                onPress={toggleSpeaker}
                accessibilityLabel={speakerOn ? 'Speaker off' : 'Speaker on'}
              >
                <Icon name={speakerOn ? 'speaker' : 'speaker-off'} size={22} color="#fff" />
              </Pressable>
            ) : null}
            {speakerAvailable && devices.bluetooth ? (
              <Pressable
                style={[styles.ctrl, styles.ctrlMuted, btRoute && styles.ctrlOn]}
                onPress={chooseBluetooth}
                accessibilityLabel="Use Bluetooth headset"
              >
                <Icon name="bluetooth" size={22} color="#fff" />
              </Pressable>
            ) : null}
            {callOpen && myState === 'joined' && call ? (
              <Pressable
                style={[styles.ctrl, styles.ctrlMuted]}
                onPress={() => setPickerOpen(true)}
                accessibilityLabel="Add people"
              >
                <Icon name="person-add" size={22} color="#fff" />
              </Pressable>
            ) : null}
            <Pressable
              style={[styles.ctrl, styles.decline]}
              onPress={onEndPress}
              accessibilityLabel="End call"
            >
              <Icon name="call-end" size={26} color="#fff" />
            </Pressable>
          </>
        )}
      </View>
      {!ringingMe && callOpen && myState === 'joined' ? (
        <Text style={styles.addLabel}>Add people · rings their phones</Text>
      ) : null}

      {call ? (
        <CallPeoplePicker
          visible={pickerOpen}
          call={call}
          onClose={() => setPickerOpen(false)}
          onInvited={onInvited}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  minimize: { position: 'absolute', top: 58, left: 14, zIndex: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1, backgroundColor: colors.tealDark, paddingHorizontal: 20, alignItems: 'center' },
  rootVideo: { backgroundColor: '#0A2F28' },
  kindLabel: {
    marginTop: 12,
    fontFamily: font.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  title: { marginTop: 8, fontFamily: font.semibold, fontSize: 22, color: '#fff', textAlign: 'center' },
  sub: { marginTop: 6, fontFamily: font.regular, fontSize: 15, color: 'rgba(255,255,255,0.85)' },
  netBanner: {
    marginTop: 8,
    backgroundColor: colors.warning,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  netText: { color: '#fff', fontFamily: font.medium, fontSize: 12 },
  loadError: {
    marginTop: 8,
    paddingHorizontal: 24,
    fontFamily: font.regular,
    fontSize: 13,
    color: '#FECACA',
    textAlign: 'center',
  },
  notice: {
    marginTop: 8,
    paddingHorizontal: 16,
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.gold,
    textAlign: 'center',
  },
  mediaHint: {
    marginTop: 8,
    paddingHorizontal: 16,
    fontFamily: font.regular,
    fontSize: 11,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
    lineHeight: 15,
  },
  mediaHintDim: {
    marginTop: 4,
    paddingHorizontal: 16,
    fontFamily: font.regular,
    fontSize: 10,
    color: 'rgba(255,255,255,0.45)',
    textAlign: 'center',
  },
  stage: { flex: 1, width: '100%', marginTop: 10 },
  voiceList: { paddingVertical: 12, gap: 10, alignItems: 'stretch', flexGrow: 1, justifyContent: 'center' },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: radius.lg,
    padding: 12,
  },
  personName: { fontFamily: font.semibold, fontSize: 16, color: '#fff' },
  personState: { fontFamily: font.regular, fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  avatarMd: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  avatarRinging: { borderColor: colors.gold },
  avatarMdText: { fontFamily: font.semibold, fontSize: 16, color: '#fff' },
  voiceOrb: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.25)',
    alignSelf: 'center',
  },
  voiceOrbPulse: { borderColor: colors.gold },
  avatarLetterLg: { fontFamily: font.semibold, fontSize: 48, color: '#fff' },
  videoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', paddingBottom: 8 },
  videoTile: {
    width: '48%',
    aspectRatio: 3 / 4,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  tileCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tileLabelWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  tileName: { fontFamily: font.semibold, fontSize: 12, color: '#fff' },
  tileState: { fontFamily: font.regular, fontSize: 10, color: 'rgba(255,255,255,0.8)' },
  waiting: { fontFamily: font.regular, fontSize: 14, color: 'rgba(255,255,255,0.7)', textAlign: 'center' },
  selfPreview: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 96,
    height: 128,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.4)',
    backgroundColor: '#000',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 14,
    paddingBottom: 8,
  },
  addLabel: {
    fontFamily: font.regular,
    fontSize: 10,
    color: 'rgba(255,255,255,0.5)',
    marginBottom: 14,
  },
  ctrl: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  ctrlMuted: { backgroundColor: 'rgba(255,255,255,0.18)' },
  ctrlOn: { backgroundColor: colors.gold },
  accept: { backgroundColor: colors.success, width: 64, height: 64, borderRadius: 32 },
  decline: { backgroundColor: colors.danger },
});
