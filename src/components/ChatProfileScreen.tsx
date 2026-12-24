import { roleTitleLong } from '../lib/orgTermsStore';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Chip } from './Chip';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { ReportSheet, confirmBlock, confirmUnblock, type ReportTarget } from './chat/ReportSheet';
import { useBlockedIds } from '../lib/blocks';
import { loadChatPersonProfile, type ChatPersonProfile } from '../lib/chat';
import { resolveDmChannel } from '../lib/openDm';
import { workModeLabel, workModeTone } from '../lib/workMode';
import { firstParam } from '../utils/params';
import { colors, font, radius } from '../theme/tokens';

/** The organisation's own word for a role ("Senior Pastor", "Teacher" ...). */
const roleLabelFor = (role: string) => roleTitleLong(role) ?? role;

/**
 * Brief profile opened from a chat (tap a sender's name or avatar). Shows only avatar, name, role, department,
 * branch and work mode — never contact details, standing, analytics or attendance.
 */
export function ChatProfileScreen({ chatsBase }: { chatsBase: string }) {
  const params = useLocalSearchParams<{ userId?: string; channelId?: string }>();
  const userId = firstParam(params.userId) ?? '';
  const router = useRouter();
  const [profile, setProfile] = useState<ChatPersonProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const blocked = useBlockedIds();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    void loadChatPersonProfile(userId).then((r) => {
      if (!alive) return;
      setProfile(r.profile);
      setError(r.profile ? null : (r.error ?? 'Could not load this profile.'));
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  const message = useCallback(async () => {
    if (!profile || opening) return;
    setOpening(true);
    try {
      const res = await resolveDmChannel(profile.id);
      if (!res.ok || !res.id) {
        Alert.alert('Could not open chat', res.error ?? 'Try again.');
        return;
      }
      router.replace(`${chatsBase}/${res.id}` as never);
    } finally {
      setOpening(false);
    }
  }, [profile, opening, router, chatsBase]);

  const roleText = profile ? profile.jobTitle || roleLabelFor(profile.role) : '';

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Profile" />
      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 40 }} />
      ) : !profile ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Profile unavailable</Text>
          <Text style={styles.emptyBody}>{error}</Text>
        </View>
      ) : (
        <>
          <View style={styles.hero}>
            <Avatar initials={profile.initials} userId={profile.id} uri={profile.avatarUrl} size={84} />
            <Text style={styles.name}>{profile.name}</Text>
            <Text style={styles.role}>{roleText}</Text>
            <View style={styles.chips}>
              <Chip label={workModeLabel(profile.workMode)} tone={workModeTone(profile.workMode)} />
              {!profile.active ? <Chip label="No longer active" tone="neutral" /> : null}
              {profile.isMe ? <Chip label="You" tone="teal" /> : null}
            </View>
          </View>

          <View style={styles.card}>
            {(
              [
                ['Role', roleLabelFor(profile.role)],
                ['Department', profile.department || '—'],
                ['Branch', profile.branch || '—'],
                ['Work mode', workModeLabel(profile.workMode)],
              ] as [string, string][]
            ).map(([k, v], i, arr) => (
              <View key={k} style={[styles.row, i < arr.length - 1 && styles.rowBorder]}>
                <Text style={styles.k}>{k}</Text>
                <Text style={styles.v}>{v}</Text>
              </View>
            ))}
          </View>

          {!profile.isMe && profile.active ? (
            <Button label={opening ? 'Opening…' : 'Message'} onPress={() => void message()} disabled={opening || blocked.has(profile.id)} />
          ) : null}
          {!profile.isMe ? (
            <View style={{ gap: 4, marginTop: 8 }}>
              <Button label="Report user" variant="ghost" textStyle={{ color: colors.danger }} onPress={() => setReport({ userId: profile.id, name: profile.name })} />
              <Button
                label={blocked.has(profile.id) ? 'Unblock user' : 'Block user'}
                variant="ghost"
                textStyle={{ color: colors.danger }}
                onPress={() => (blocked.has(profile.id) ? confirmUnblock(profile.id, profile.name) : confirmBlock(profile.id, profile.name))}
              />
            </View>
          ) : null}
          <ReportSheet target={report} onClose={() => setReport(null)} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: 8, marginBottom: 20 },
  name: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 12, textAlign: 'center' },
  role: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 2, textAlign: 'center' },
  chips: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 18,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 13 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  k: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  v: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  emptyTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6, lineHeight: 18 },
});
