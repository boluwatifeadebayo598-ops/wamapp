import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from './index';
import { getWorker, type RequestItem } from '../data/mock';
import { useCachedDetail } from '../hooks/useCachedDetail';
import { peekRequest } from '../lib/cachedLookup';
import { resolveRequest } from '../lib/requests';
import { colors, font, layout, radius, shadow } from '../theme/tokens';
import { RequestAttachmentsView } from './ComplaintAttachments';

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

type Props = {
  /** e.g. "/(hr)/requests" */
  base: string;
  /** HR/Admin and CEO only. Everyone else gets a read-only view. */
  canDecide: boolean;
};

/**
 * One request detail for every org role. The tapped row is already in the cached list, so it paints on the first
 * frame (no spinner); the full record is fetched behind it and replaces the seed.
 */
export function RequestDetailScreen({ base, canDecide }: Props) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const rid = String(id);
  const [liveFlag, setLiveFlag] = React.useState(() => peekRequest(rid) != null);

  const { item: r, loading } = useCachedDetail<RequestItem>({
    id: rid,
    label: 'request',
    seed: () => peekRequest(rid),
    load: async () => {
      const { request, live } = await resolveRequest(rid);
      setLiveFlag(live);
      return request;
    },
  });
  const live = liveFlag;
  const demoWorker = !live && r ? getWorker(r.workerId) : undefined;

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Request" href={base} />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!r) {
    return (
      <Screen>
        <ScreenHeader title="Request" href={base} />
        <Text>Request not found</Text>
      </Screen>
    );
  }

  const rows: [string, string][] = [
    ['Category', r.type === 'Leave' ? 'Annual leave' : r.type],
    ['When', r.dates ?? '—'],
    ['Duration', r.dates ?? '—'],
  ];
  if (!live && r.type === 'Leave') rows.push(['Balance after', '9 days annual'], ['Handover', '—']);
  rows.push(['Branch', live ? (r.branch ?? '—') : `${r.branch ?? '—'} · Nigeria`], ['Submitted', r.submittedAt]);
  if (r.amount) rows.splice(2, 0, ['Amount', r.amount]);

  const avatarInitials = demoWorker?.initials ?? initialsOf(r.workerName);
  const roleLine = live
    ? [r.branch].filter(Boolean).join(' · ') || 'Worker'
    : `${demoWorker?.role ?? 'Worker'} · Operations · ${r.branch?.split(' ')[0] ?? '—'}`;

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Request" href={base} />

      <View style={styles.hero}>
        <Avatar initials={avatarInitials} userId={r.workerId} size={48} />
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{r.workerName}</Text>
            <Chip
              label={r.status[0].toUpperCase() + r.status.slice(1)}
              tone={r.status === 'pending' ? 'pending' : r.status === 'approved' ? 'approved' : 'rejected'}
            />
          </View>
          <Text style={styles.role}>{roleLine}</Text>
        </View>
      </View>

      <View style={styles.card}>
        {rows.map(([k, v], i) => (
          <View key={k} style={[styles.row, i < rows.length - 1 && styles.border]}>
            <Text style={styles.k}>{k}</Text>
            <Text style={styles.v}>{v}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.section}>Reason</Text>
      <View style={styles.reason}>
        <Text style={styles.reasonBody}>{r.detail}</Text>
      </View>
      <RequestAttachmentsView requestId={r.id} />

      {r.responseNote ? (
        <>
          <Text style={styles.section}>HR / CEO response</Text>
          <View style={[styles.reason, { backgroundColor: colors.soft, borderColor: colors.teal }]}>
            <Text style={styles.respLabel}>Response note</Text>
            <Text style={styles.reasonBody}>{r.responseNote}</Text>
          </View>
        </>
      ) : null}

      {r.status === 'pending' && canDecide ? (
        <View style={styles.actions}>
          <Pressable
            style={styles.reject}
            accessibilityRole="button"
            accessibilityLabel="Reject request"
            onPress={() => router.push({ pathname: `${base}/decide` as never, params: { id: r.id, action: 'rejected' } })}
          >
            <Text style={styles.rejectX}>✕</Text>
            <Text style={styles.rejectText}>Reject</Text>
          </Pressable>
          <Pressable
            style={styles.approve}
            accessibilityRole="button"
            accessibilityLabel="Approve request"
            onPress={() => router.push({ pathname: `${base}/decide` as never, params: { id: r.id, action: 'approved' } })}
          >
            <Icon name="check" size={16} color="#fff" />
            <Text style={styles.approveText}>Approve</Text>
          </Pressable>
        </View>
      ) : null}

      {r.status === 'pending' && !canDecide ? (
        <View style={styles.noteBox}>
          <Text style={styles.noteTitle}>HR / CEO decide</Text>
          <Text style={styles.noteBody}>
            {live
              ? 'Only HR/Admin and the CEO can approve or reject requests. Use chat to advise them if needed.'
              : 'Demo mode — switch to HR or CEO to approve, or sign in live for real org data.'}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: 12, marginBottom: layout.cardGap, alignItems: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontFamily: font.bold, fontSize: 18, color: colors.ink },
  role: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: layout.cardGap,
    overflow: 'hidden',
    ...shadow.card,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  k: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  v: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, textAlign: 'right', flex: 1 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  reason: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: layout.cardGap,
  },
  reasonBody: { fontFamily: font.regular, fontSize: 14, color: colors.ink, lineHeight: 21 },
  respLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.teal, marginBottom: 6 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 12 },
  reject: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.softDanger,
    borderRadius: radius.md,
    paddingVertical: 14,
  },
  rejectX: { color: colors.danger, fontSize: 14, fontFamily: font.bold },
  rejectText: { fontFamily: font.semibold, fontSize: 15, color: colors.danger },
  approve: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.teal,
    borderRadius: radius.md,
    paddingVertical: 14,
  },
  approveText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
  noteBox: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 12,
  },
  noteTitle: { fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 4 },
  noteBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19 },
});
