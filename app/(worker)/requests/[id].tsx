import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, Screen, ScreenHeader } from '../../../src/components';
import { type RequestItem, worker } from '../../../src/data/mock';
import { useCachedDetail } from '../../../src/hooks/useCachedDetail';
import { peekRequest } from '../../../src/lib/cachedLookup';
import { cancelRequestLive, removeRequestFromCaches, resolveRequest } from '../../../src/lib/requests';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { RequestAttachmentsView } from '../../../src/components/ComplaintAttachments';

export default function WorkerRequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const rid = String(id);
  const [live, setLive] = useState(() => peekRequest(rid) != null);

  // The row the worker tapped is already in the cached list: show it now, refine from the server behind it.
  const { item: r, loading } = useCachedDetail<RequestItem>({
    id: rid,
    label: 'request.worker',
    seed: () => peekRequest(rid),
    load: async () => {
      const { request, live: isLive } = await resolveRequest(rid);
      setLive(isLive);
      if (!isLive && request && request.workerId !== worker.workerId) return null;
      return request;
    },
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Request" href="/(worker)/requests" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!r) {
    return (
      <Screen>
        <ScreenHeader title="Request" href="/(worker)/requests" />
        <Text>Request not found</Text>
      </Screen>
    );
  }

  const rows: [string, string][] = [
    ['Category', live ? r.type : r.type === 'Leave' ? 'Annual leave' : r.type],
    ['When', r.dates ?? '—'],
    ['Branch', r.branch ?? '—'],
    ['Submitted', r.submittedAt],
    ...(live ? [] : ([['Approver', 'Your manager / HR']] as [string, string][])),
  ];
  if (r.amount) rows.splice(2, 0, ['Amount', r.amount]);

  const onCancel = () => {
    Alert.alert('Cancel request?', 'This removes your pending request.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel request',
        style: 'destructive',
        onPress: () => {
          void cancelRequestLive(r.id).then((res) => {
            if (!res.ok) {
              Alert.alert('Cancel failed', res.error ?? 'Try again.');
              return;
            }
            removeRequestFromCaches(r.id);
            router.dismissTo('/(worker)/requests');
          });
        },
      },
    ]);
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Request" href="/(worker)/requests" />

      <View style={styles.hero}>
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{r.type}</Text>
            <Chip
              label={r.status[0].toUpperCase() + r.status.slice(1)}
              tone={
                r.status === 'pending'
                  ? 'pending'
                  : r.status === 'approved'
                    ? 'approved'
                    : 'rejected'
              }
            />
          </View>
          <Text style={styles.role}>
            Your request · {live ? 'live' : worker.badge}
          </Text>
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
          <Text style={styles.section}>Approver response</Text>
          <View style={[styles.reason, { backgroundColor: colors.soft, borderColor: colors.teal }]}>
            <Text style={styles.respLabel}>Response note</Text>
            <Text style={styles.reasonBody}>{r.responseNote}</Text>
          </View>
        </>
      ) : null}

      {r.status === 'pending' ? (
        <Button label="Cancel pending request" variant="danger" onPress={onCancel} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', gap: 12, marginBottom: 16, alignItems: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontFamily: font.bold, fontSize: 18, color: colors.ink },
  role: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 16,
    overflow: 'hidden',
    ...shadow.card,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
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
    marginBottom: 16,
  },
  reasonBody: { fontFamily: font.regular, fontSize: 14, color: colors.ink, lineHeight: 21 },
  respLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.teal, marginBottom: 6 },
});
