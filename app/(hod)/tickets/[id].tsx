import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, Screen, ScreenHeader, Timeline } from '../../../src/components';
import type { TicketItem } from '../../../src/data/mock';
import { useCachedDetail } from '../../../src/hooks/useCachedDetail';
import { peekTicket } from '../../../src/lib/cachedLookup';
import { resolveTicketItem } from '../../../src/lib/tickets';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { HR_SHELL_USER, useOpenDm } from '../../../src/lib/openDm';

export default function TicketDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const openDm = useOpenDm('/(hod)/chats');
  const { item: t, loading } = useCachedDetail<TicketItem>({
    id: String(id),
    label: 'ticket',
    seed: () => peekTicket(String(id)),
    load: async () => (await resolveTicketItem(String(id))).ticket,
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Ticket" href="/(hod)/tickets" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!t) {
    return (
      <Screen>
        <ScreenHeader title="Ticket" href="/(hod)/tickets" />
        <Text>Ticket not found</Text>
      </Screen>
    );
  }

  const rows: [string, string][] = [
    ['Category', t.category],
    ['Raised by', t.raisedBy ?? t.workerName],
    ['Issued by', t.issuedBy ?? 'HR/Admin'],
    ['Concerned', t.concerned ?? t.workerName],
    ['Department', t.location ?? '—'],
    ['Location', t.location ?? '—'],
    ['Opened', t.openedAt],
    [
      'Worker status',
      t.workerStatus ??
        (t.status === 'acknowledged'
          ? 'Acknowledged'
          : t.status === 'contested'
            ? 'Contested'
            : t.status === 'resolved'
              ? 'Resolved'
              : 'Not yet responded'),
    ],
    ['Your view', 'Read-only activity'],
  ];

  const adviseHr = () => {
    openDm(HR_SHELL_USER, { name: 'HR', params: { adviseTicket: t.id, fromTicket: t.id } });
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={t.code ?? `Ticket #${t.id.replace(/\D/g, '') || t.id}`} href="/(hod)/tickets" />

      <View style={styles.badges}>
        <Chip
          label={`${t.severity[0].toUpperCase() + t.severity.slice(1)} · ${
            t.status === 'open'
              ? 'Open'
              : t.status === 'contested'
                ? 'Contested'
                : t.status === 'resolved'
                  ? 'Resolved'
                  : 'Open'
          }`}
          tone={t.severity === 'high' ? 'danger' : t.severity === 'medium' ? 'warning' : 'neutral'}
        />
        <Chip
          label={
            t.status === 'contested'
              ? 'Contested'
              : t.status === 'resolved'
                ? 'Resolved'
                : 'Awaiting worker'
          }
          tone={t.status === 'contested' ? 'warning' : 'teal'}
        />
        <Text style={styles.catAside}>{t.category}</Text>
      </View>

      <Text style={styles.h}>{t.title}</Text>
      <Text style={styles.summary}>{t.summary}</Text>

      <View style={styles.card}>
        {rows.map(([k, v], i) => (
          <View key={k} style={[styles.row, i < rows.length - 1 && styles.border]}>
            <Text style={styles.k}>{k}</Text>
            <Text style={styles.v}>{v}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.section}>Activity timeline</Text>
      <Timeline events={t.timeline} />

      <View style={styles.banner}>
        <Text style={styles.bannerTitle}>View only · HR owns tickets</Text>
        <Text style={styles.bannerBody}>
          HR issues and resolves. You see Ops-related activity. To advise, message HR in chat — never ticket buttons.
        </Text>
      </View>
      <Button label="Advise HR · open DM" variant="secondary" onPress={() => void adviseHr()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 },
  catAside: { marginLeft: 'auto', fontFamily: font.medium, fontSize: 12, color: colors.muted },
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4, marginBottom: 8 },
  summary: { fontFamily: font.regular, fontSize: 14, color: colors.muted, lineHeight: 21, marginBottom: 16 },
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
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginBottom: 10 },
  banner: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 12,
    marginVertical: 12,
  },
  bannerTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  bannerBody: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 4,
    lineHeight: 18,
  },
});
