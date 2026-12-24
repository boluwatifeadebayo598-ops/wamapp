import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, Screen, ScreenHeader } from '../../../../src/components';
import type { ComplaintItem } from '../../../../src/data/mock';
import { useCachedDetail } from '../../../../src/hooks/useCachedDetail';
import { peekComplaint } from '../../../../src/lib/cachedLookup';
import { resolveComplaintItem } from '../../../../src/lib/tickets';
import { colors, font, radius, shadow } from '../../../../src/theme/tokens';
import { ComplaintAttachmentsView } from '../../../../src/components/ComplaintAttachments';

export default function ComplaintDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  // The tapped complaint is already in the cached ticket list: paint it at once, refine behind it.
  const { item: fresh, loading } = useCachedDetail<ComplaintItem>({
    id: String(id),
    label: 'complaint',
    seed: () => peekComplaint(String(id)),
    load: async () => (await resolveComplaintItem(String(id))).complaint,
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Complaint" href="/(national)/tickets" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!fresh) {
    return (
      <Screen>
        <ScreenHeader title="Complaint" href="/(national)/tickets" />
        <Text>Complaint not found</Text>
      </Screen>
    );
  }

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={fresh.code ?? 'Complaint'} href="/(national)/tickets" />
      <View style={styles.top}>
        <Chip
          label={fresh.statusLabel ?? (fresh.status === 'open' ? 'Open' : 'Responded')}
          tone={fresh.status === 'open' ? 'pending' : 'success'}
        />
        <Chip label={fresh.category ?? 'General'} tone="teal" />
      </View>
      <Text style={styles.h}>{fresh.title}</Text>
      <Text style={styles.meta}>
        {fresh.fromName} · {fresh.branchLabel ?? '—'} · {fresh.submittedAt}
      </Text>
      <View style={styles.card}>
        <Text style={styles.body}>{fresh.body}</Text>
      </View>
      <ComplaintAttachmentsView complaintId={fresh.id} />
      {fresh.response ? (
        <View style={[styles.card, { borderColor: colors.teal, backgroundColor: colors.soft }]}>
          <Text style={styles.respLabel}>Response</Text>
          <Text style={styles.body}>{fresh.response}</Text>
        </View>
      ) : (
        <Button
          label="Respond"
          onPress={() =>
            router.push({ pathname: '/(national)/tickets/complaint/respond', params: { id: fresh.id } })
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  meta: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 8,
    marginBottom: 14,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 16,
    ...shadow.card,
  },
  body: { fontFamily: font.regular, fontSize: 14, color: colors.ink, lineHeight: 21 },
  respLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.teal, marginBottom: 6 },
});
