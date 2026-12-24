import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Chip, Icon, Screen, ScreenHeader, Timeline } from '../../../src/components';
import { worker, type TicketItem } from '../../../src/data/mock';
import { useCachedDetail } from '../../../src/hooks/useCachedDetail';
import { peekTicket } from '../../../src/lib/cachedLookup';
import { applyTicketAction, resolveTicketItem } from '../../../src/lib/tickets';
import { getAuthUserId } from '../../../src/lib/session';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';

export default function WorkerTicketDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [live, setLive] = useState(() => peekTicket(String(id)) != null);
  const [uid, setUid] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // The ticket the worker tapped is already in the cached list: paint it now, refine behind it.
  const { item: t, loading, setItem: setT } = useCachedDetail<TicketItem>({
    id: String(id),
    label: 'ticket.worker',
    seed: () => peekTicket(String(id)),
    load: async () => {
      const [{ ticket, live: isLive }, authId] = await Promise.all([resolveTicketItem(String(id)), getAuthUserId()]);
      setLive(isLive);
      setUid(authId);
      return ticket;
    },
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Ticket" href="/(worker)/tickets" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  const owns =
    !!t &&
    (live ? (uid ? t.workerId === uid : true) : t.workerId === worker.workerId);

  if (!t || !owns) {
    return (
      <Screen>
        <ScreenHeader title="Ticket" href="/(worker)/tickets" />
        <Text>Ticket not found</Text>
      </Screen>
    );
  }

  const canAct = t.status === 'open';

  const rows: [string, string][] = [
    ['Category', t.category],
    ['Issued by', t.issuedBy ?? 'HR/Admin'],
    ['Concerned', `You · ${live ? t.workerName : worker.name}`],
    ['Opened', t.openedAt],
    ['Your action', canAct ? 'Ack or Contest' : t.workerStatus ?? t.status],
  ];

  const onAck = () => {
    Alert.alert('Acknowledge ticket?', 'Ack closes this ticket automatically.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Acknowledge',
        onPress: () => {
          void (async () => {
            setSaving(true);
            try {
              const res = await applyTicketAction(t.id, 'ack', 'Ack closes the ticket automatically.');
              if (!res.ok) {
                Alert.alert('Could not acknowledge', res.error ?? 'Try again.');
                return;
              }
              router.dismissTo('/(worker)/tickets');
            } finally {
              setSaving(false);
            }
          })();
        },
      },
    ]);
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader
        title={t.code ?? `Ticket #${t.id.replace(/\D/g, '') || t.id}`}
        href="/(worker)/tickets"
      />

      <View style={styles.badges}>
        <Chip
          label={`${t.severity[0].toUpperCase() + t.severity.slice(1)} · ${
            t.status === 'open'
              ? 'Open'
              : t.status === 'contested'
                ? 'Contested'
                : t.status === 'acknowledged'
                  ? 'Acknowledged'
                  : 'Resolved'
          }`}
          tone={t.severity === 'high' ? 'danger' : t.severity === 'medium' ? 'warning' : 'neutral'}
        />
        <Chip
          label={
            t.status === 'open'
              ? 'Awaiting you'
              : t.status === 'contested'
                ? 'With HR'
                : t.status === 'acknowledged'
                  ? 'Closed'
                  : 'Resolved'
          }
          tone={t.status === 'open' || t.status === 'contested' ? 'warning' : 'success'}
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

      <Text style={styles.section}>Activity</Text>
      <Timeline events={t.timeline} />

      {canAct ? (
        <View style={styles.actions}>
          <Pressable
            style={styles.contest}
            disabled={saving}
            onPress={() =>
              router.push({ pathname: '/(worker)/tickets/contest', params: { id: t.id } })
            }
          >
            <Icon name="alert" size={18} color={colors.danger} />
            <Text style={styles.contestText}>Contest</Text>
          </Pressable>
          <Pressable style={[styles.ack, saving && { opacity: 0.6 }]} onPress={onAck} disabled={saving}>
            <Icon name="check" size={16} color="#fff" />
            <Text style={styles.ackText}>Acknowledge</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>
            {t.status === 'contested'
              ? 'Contest with HR'
              : t.status === 'acknowledged'
                ? 'Closed by your acknowledgement'
                : 'Ticket closed'}
          </Text>
          <Text style={styles.bannerBody}>
            {t.status === 'contested'
              ? 'HR will Uphold or Dismiss. No further action from you until HR decides.'
              : 'You cannot Issue or Resolve — only Ack / Contest on open tickets.'}
          </Text>
        </View>
      )}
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
  actions: { flexDirection: 'row', gap: 10, marginTop: 16, marginBottom: 12 },
  contest: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  contestText: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  ack: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.teal,
    borderRadius: radius.md,
    paddingVertical: 14,
  },
  ackText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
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
