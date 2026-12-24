import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { startRingtone, stopTone } from '../lib/callTones';
import { useRouter, useSegments } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  acceptCall,
  cleanupStaleCalls,
  declineCall,
  listRingingCalls,
  subscribeMyCallInvites,
  type RingingCall,
} from '../lib/calls';
import { getAuthUserId, hasLiveSession } from '../lib/session';
import { alertPermissionNeeded, alertMediaFailure, ensureCallPermissions } from '../lib/webrtcMedia';
import { colors, font, radius } from '../theme/tokens';
import { Icon } from './Icon';

const POLL_MS = 8000;
const RING_MS = 45_000;

/**
 * App-wide incoming-call ring. Mounted once per signed-in role layout (via RequireAuth).
 * Works for DMs, groups and "added to a call" invites: anything that puts MY participant row in
 * `ringing`. Sources: realtime on my participant rows, app foreground, push received / tapped, and an
 * 8 s poll as a safety net. Limitation: this is an in-app ring + push banner, not a lock-screen
 * full-screen call UI (that needs CallKit / ConnectionService native code).
 */
export function IncomingCallListener() {
  const router = useRouter();
  const segments = useSegments() as string[];
  const [ringing, setRinging] = useState<RingingCall | null>(null);
  const [busy, setBusy] = useState(false);
  const segmentsRef = useRef<string[]>(segments);
  segmentsRef.current = segments;
  const dismissed = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    if (!(await hasLiveSession())) {
      setRinging(null);
      return;
    }
    const list = await listRingingCalls();
    const onCallScreen = segmentsRef.current.includes('call');
    const next = onCallScreen ? undefined : list.find((c) => !dismissed.current.has(c.callId));
    setRinging(next ?? null);
  }, []);

  useEffect(() => {
    let alive = true;
    let unsub: () => void = () => undefined;
    let poll: ReturnType<typeof setInterval> | null = null;
    const notifSubs: { remove: () => void }[] = [];
    void (async () => {
      const uid = await getAuthUserId();
      if (!alive || !uid) return;
      void cleanupStaleCalls();
      void refresh();
      unsub = subscribeMyCallInvites(uid, () => void refresh()).unsubscribe;
      poll = setInterval(() => {
        if (AppState.currentState === 'active') void refresh();
      }, POLL_MS);
      try {
        const Notifications = await import('expo-notifications');
        const onNotif = (n: { request?: { content?: { data?: Record<string, unknown> } } }) => {
          if (n?.request?.content?.data?.type === 'call') void refresh();
        };
        notifSubs.push(Notifications.addNotificationReceivedListener(onNotif));
        notifSubs.push(Notifications.addNotificationResponseReceivedListener((r) => onNotif(r.notification)));
      } catch {
        /* notifications unavailable (Expo Go on some platforms) */
      }
    })();
    const appSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    return () => {
      alive = false;
      unsub();
      if (poll) clearInterval(poll);
      appSub.remove();
      notifSubs.forEach((s) => s.remove());
    };
  }, [refresh]);

  // Re-check when navigating (e.g. leaving the call screen while another call is ringing).
  const segKey = segments.join('/');
  useEffect(() => {
    void refresh();
  }, [segKey, refresh]);

  // Vibrate while ringing; stop after the ring window.
  useEffect(() => {
    if (!ringing) return;
    startRingtone();
    let iv: ReturnType<typeof setInterval> | null = null;
    if (Platform.OS === 'android') {
      Vibration.vibrate([0, 700, 500], true);
    } else {
      Vibration.vibrate();
      iv = setInterval(() => Vibration.vibrate(), 1800);
    }
    const left = Math.max(1000, RING_MS - (Date.now() - Date.parse(ringing.invitedAt || String(Date.now()))));
    const t = setTimeout(() => {
      dismissed.current.add(ringing.callId);
      setRinging(null);
    }, left);
    return () => {
      stopTone('ringtone');
      Vibration.cancel();
      if (iv) clearInterval(iv);
      clearTimeout(t);
    };
  }, [ringing]);

  const accept = () => {
    if (!ringing || busy) return;
    const call = ringing;
    setBusy(true);
    void (async () => {
      try {
        const perms = await ensureCallPermissions(call.kind);
        if (!perms.micGranted) {
          alertPermissionNeeded(call.kind, perms.blocked);
          return;
        }
        const res = await acceptCall(call.callId);
        if (!res.ok) {
          alertMediaFailure(res.error ?? 'Could not join the call.');
          dismissed.current.add(call.callId);
          setRinging(null);
          return;
        }
        dismissed.current.add(call.callId);
        setRinging(null);
        const base = segmentsRef.current[0];
        if (!base || !base.startsWith('(')) return;
        router.push({
          pathname: `/${base}/chats/call` as never,
          params: {
            callId: call.callId,
            channelId: call.channelId,
            title: encodeURIComponent(call.channelKind === 'dm' ? call.callerName : call.channelName || 'Group call'),
            kind: call.kind,
            role: 'callee',
            live: '1',
          },
        } as never);
      } finally {
        setBusy(false);
      }
    })();
  };

  const decline = () => {
    if (!ringing || busy) return;
    const call = ringing;
    dismissed.current.add(call.callId);
    setRinging(null);
    void declineCall(call.callId);
  };

  if (!ringing) return null;
  const isGroup = ringing.channelKind !== 'dm';
  const who =
    ringing.invitedByName && ringing.invitedByName !== ringing.callerName
      ? `${ringing.invitedByName} added you to a call`
      : `${ringing.callerName} is calling…`;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={decline} statusBarTranslucent>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
          <Text style={styles.kind}>Incoming {ringing.kind === 'video' ? 'video' : 'voice'} call</Text>
          <View style={styles.orb}>
            <Text style={styles.orbText}>{(ringing.callerName.trim()[0] || '?').toUpperCase()}</Text>
          </View>
          <Text style={styles.name}>{isGroup ? ringing.channelName || 'Group call' : ringing.callerName}</Text>
          <Text style={styles.sub}>
            {who}
            {ringing.joinedCount > 1 ? ` · ${ringing.joinedCount} already in` : ''}
          </Text>
          <View style={styles.row}>
            <Pressable style={[styles.btn, styles.decline]} onPress={decline} accessibilityLabel="Decline call">
              <Icon name="call-end" size={28} color="#fff" />
            </Pressable>
            <Pressable
              style={[styles.btn, styles.accept]}
              onPress={accept}
              disabled={busy}
              accessibilityLabel="Accept call"
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Icon name="phone" size={28} color="#fff" />}
            </Pressable>
          </View>
          <Text style={styles.hint}>Decline · Accept</Text>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.tealDark },
  sheet: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  kind: {
    fontFamily: font.medium,
    fontSize: 13,
    color: 'rgba(255,255,255,0.75)',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  orb: {
    marginTop: 28,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: colors.teal,
    borderWidth: 4,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbText: { fontFamily: font.semibold, fontSize: 48, color: '#fff' },
  name: { marginTop: 24, fontFamily: font.semibold, fontSize: 26, color: '#fff', textAlign: 'center' },
  sub: { marginTop: 8, fontFamily: font.regular, fontSize: 15, color: 'rgba(255,255,255,0.85)', textAlign: 'center' },
  row: { flexDirection: 'row', gap: 56, marginTop: 56 },
  btn: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  decline: { backgroundColor: colors.danger },
  accept: { backgroundColor: colors.success },
  hint: { marginTop: 12, fontFamily: font.regular, fontSize: 11, color: 'rgba(255,255,255,0.5)', borderRadius: radius.sm },
});
