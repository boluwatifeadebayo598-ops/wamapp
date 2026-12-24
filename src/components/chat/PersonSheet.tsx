import { roleTitleLong } from '../../lib/orgTermsStore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '../Avatar';
import { Sheet } from './ui';
import { ReportSheet, confirmBlock, confirmUnblock, type ReportTarget } from './ReportSheet';
import { useBlockedIds } from '../../lib/blocks';
import { loadChatPersonProfile, type ChatPersonProfile } from '../../lib/chat';
import { resolveDmChannel } from '../../lib/openDm';
import { acceptCall, getOpenCallForChannel, startCall, type CallKind } from '../../lib/calls';
import { alertPermissionNeeded, ensureCallPermissions } from '../../lib/webrtcMedia';
import { colors, font, radius } from '../../theme/tokens';

/** The organisation's own word for a role ("Senior Pastor", "Teacher" ...). */
const roleLabelFor = (role: string) => roleTitleLong(role) ?? role;

/**
 * Tap a person anywhere in chat: a card with name, role, department and (only in companies with 2+ branches) branch,
 * and four buttons: Message, Audio call, Video call, View profile. Shows only what the database says this viewer may see.
 */
export function PersonSheet({ userId, chatsBase, onClose }: { userId: string | null; chatsBase: string; onClose: () => void }) {
  const router = useRouter();
  const [profile, setProfile] = useState<ChatPersonProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const blocked = useBlockedIds();

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setProfile(null);
    setError(null);
    void loadChatPersonProfile(userId).then((r) => {
      if (!alive) return;
      setProfile(r.profile);
      if (!r.profile) setError(r.error ?? 'Profile unavailable.');
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  const dm = async (): Promise<string | null> => {
    if (!profile) return null;
    const res = await resolveDmChannel(profile.id);
    if (!res.ok || !res.id) {
      Alert.alert('Could not open chat', res.error ?? 'Try again.');
      return null;
    }
    return res.id;
  };

  const message = async () => {
    if (busy) return;
    setBusy('message');
    try {
      const id = await dm();
      if (id) {
        onClose();
        router.push(`${chatsBase}/${id}` as never);
      }
    } finally {
      setBusy(null);
    }
  };

  const call = async (kind: CallKind) => {
    if (busy || !profile) return;
    setBusy(kind);
    try {
      const perms = await ensureCallPermissions(kind);
      if (!perms.micGranted) {
        alertPermissionNeeded(kind, perms.blocked);
        return;
      }
      const id = await dm();
      if (!id) return;
      const res = await startCall(id, kind);
      if (!res.ok || !res.call) {
        if (res.error === 'call_in_progress' && res.inProgressCallId) {
          const existing = await getOpenCallForChannel(id);
          if (existing) {
            const joined = await acceptCall(existing.id);
            if (joined.ok) {
              onClose();
              router.push({ pathname: `${chatsBase}/call` as never, params: { callId: existing.id, channelId: id, title: encodeURIComponent(profile.name), kind: existing.kind, role: 'callee', live: '1' } });
              return;
            }
          }
        }
        Alert.alert('Calls', res.error ?? 'Could not start the call. Check your connection and try again.');
        return;
      }
      onClose();
      router.push({ pathname: `${chatsBase}/call` as never, params: { callId: res.call.id, channelId: id, title: encodeURIComponent(profile.name), kind, role: 'caller', live: '1' } });
    } finally {
      setBusy(null);
    }
  };

  const role = profile ? profile.jobTitle || roleLabelFor(profile.role) : '';
  const Btn = ({ icon, label, onPress, k, primary }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; k: string; primary?: boolean }) => (
    <Pressable onPress={onPress} style={({ pressed }) => [st.btn, primary && st.btnPrimary, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={label}>
      {busy === k ? <ActivityIndicator size="small" color={primary ? '#fff' : colors.teal} /> : <Ionicons name={icon} size={20} color={primary ? '#fff' : colors.teal} />}
      <Text style={[st.btnText, primary && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );

  const openReport = () => {
    if (!profile) return;
    const target = { userId: profile.id, name: profile.name };
    onClose();
    setTimeout(() => setReport(target), 380); // let this sheet finish closing before the next one opens
  };

  return (
    <>
    <ReportSheet target={report} onClose={() => setReport(null)} />
    <Sheet visible={!!userId} onClose={onClose}>
      {!profile && !error ? (
        <View style={{ height: 140, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.teal} />
        </View>
      ) : error || !profile ? (
        <View style={{ paddingVertical: 28 }}>
          <Text style={st.name}>Profile unavailable</Text>
          <Text style={st.sub}>{error}</Text>
        </View>
      ) : (
        <View>
          <View style={st.head}>
            <Avatar initials={profile.initials} userId={profile.id} size={72} />
            <Text style={st.name}>{profile.name}</Text>
            {role ? <Text style={st.sub}>{role}</Text> : null}
            <View style={st.facts}>
              {profile.department ? (
                <View style={st.fact}>
                  <Ionicons name="people-outline" size={14} color={colors.teal} />
                  <Text style={st.factText}>{profile.department}</Text>
                </View>
              ) : null}
              {profile.branch ? (
                <View style={st.fact}>
                  <Ionicons name="location-outline" size={14} color={colors.goldDeep} />
                  <Text style={st.factText}>{profile.branch}</Text>
                </View>
              ) : null}
            </View>
          </View>
          {profile.isMe ? null : (
            <View style={st.row}>
              <Btn icon="chatbubble-ellipses" label="Message" k="message" onPress={() => void message()} primary />
              <Btn icon="call-outline" label="Audio" k="voice" onPress={() => void call('voice')} />
              <Btn icon="videocam-outline" label="Video" k="video" onPress={() => void call('video')} />
            </View>
          )}
          <Pressable
            style={st.viewProfile}
            onPress={() => {
              onClose();
              router.push({ pathname: `${chatsBase}/person` as never, params: { userId: profile.id } });
            }}
            accessibilityRole="button"
          >
            <Text style={st.viewProfileText}>View profile</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.teal} />
          </Pressable>
          {profile.isMe ? null : (
            <View style={st.safety}>
              <Pressable style={st.safetyBtn} onPress={openReport} accessibilityRole="button" accessibilityLabel="Report user">
                <Ionicons name="flag-outline" size={16} color={colors.danger} />
                <Text style={st.safetyText}>Report</Text>
              </Pressable>
              <Pressable
                style={st.safetyBtn}
                onPress={() => (blocked.has(profile.id) ? confirmUnblock(profile.id, profile.name) : confirmBlock(profile.id, profile.name, onClose))}
                accessibilityRole="button"
                accessibilityLabel={blocked.has(profile.id) ? 'Unblock user' : 'Block user'}
              >
                <Ionicons name="ban-outline" size={16} color={colors.danger} />
                <Text style={st.safetyText}>{blocked.has(profile.id) ? 'Unblock' : 'Block user'}</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
    </Sheet>
    </>
  );
}

const st = StyleSheet.create({
  head: { alignItems: 'center', paddingTop: 6, paddingBottom: 14, gap: 4 },
  name: { fontFamily: font.bold, fontSize: 20, color: colors.ink, marginTop: 8, textAlign: 'center' },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center' },
  facts: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.bg, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full },
  factText: { fontFamily: font.medium, fontSize: 12, color: colors.ink },
  row: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 12, borderRadius: radius.md, backgroundColor: colors.soft },
  btnPrimary: { backgroundColor: colors.teal },
  btnText: { fontFamily: font.semibold, fontSize: 12.5, color: colors.teal },
  safety: { flexDirection: 'row', justifyContent: 'center', gap: 24, paddingTop: 2 },
  safetyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 6 },
  safetyText: { fontFamily: font.semibold, fontSize: 13, color: colors.danger },
  viewProfile: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 12 },
  viewProfileText: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
});
