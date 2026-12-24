import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Chip, Screen, ScreenHeader, Timeline } from '../../../src/components';
import type { TicketItem } from '../../../src/data/mock';
import { useCachedDetail } from '../../../src/hooks/useCachedDetail';
import { peekTicket } from '../../../src/lib/cachedLookup';
import { applyTicketAction, excuseLateTicket, resolveTicketItem } from '../../../src/lib/tickets';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';

export default function HrTicketDetail() {
  const { id } = useLocalSearchParams<{ id: string; from?: string }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const { item: t, loading, setItem: setT } = useCachedDetail<TicketItem>({
    id: String(id),
    label: 'ticket',
    seed: () => peekTicket(String(id)),
    load: async () => (await resolveTicketItem(String(id))).ticket,
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Ticket" href="/(hr)/tickets" homeHref="/(hr)/home" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!t) {
    return (
      <Screen>
        <ScreenHeader title="Ticket" href="/(hr)/tickets" homeHref="/(hr)/home" />
        <Text>Ticket not found</Text>
      </Screen>
    );
  }

  const rows: [string, string][] = [
    ['Category', t.category],
    ['Raised by', t.raisedBy ?? t.workerName],
    ['Issued by', t.issuedBy ?? 'HR/Admin'],
    ['Concerned', t.concerned ?? t.workerName],
    ['Location', t.location ?? '—'],
    ['Opened', t.openedAt],
    ...(t.autoLate && t.lateMinutes ? ([['Late by', `${t.lateMinutes} min`]] as [string, string][]) : []),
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
  ];

  const resolve = () => {
    router.push({ pathname: '/(hr)/tickets/resolve', params: { id: t.id, action: 'resolve' } });
  };
  const uphold = () => {
    router.push({ pathname: '/(hr)/tickets/resolve', params: { id: t.id, action: 'uphold' } });
  };
  const dismiss = () => {
    router.push({ pathname: '/(hr)/tickets/resolve', params: { id: t.id, action: 'dismiss' } });
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={t.code ?? `Ticket #${t.id.replace(/\D/g, '') || t.id}`} href="/(hr)/tickets" homeHref="/(hr)/home" />

      <View style={styles.badges}>
        <Chip
          label={`${t.severity[0].toUpperCase() + t.severity.slice(1)} · ${
            t.status === 'open'
              ? 'Open'
              : t.status === 'contested'
                ? 'Contested'
                : t.status === 'resolved'
                  ? t.excused
                    ? 'Excused'
                    : 'Resolved'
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

      {t.status === 'resolved' ? (
        <View style={styles.banner}>
          <Text style={styles.bannerTitle}>{t.excused ? 'Excused' : 'Closed'}</Text>
          <Text style={styles.bannerBody}>
            {t.excused
              ? 'HR/Admin excused this lateness. The attendance day shows as Excused. History is retained.'
              : 'This ticket is resolved. History is retained.'}
          </Text>
        </View>
      ) : t.autoLate ? (
        <View style={{ gap: 10, marginTop: 12, marginBottom: 8 }}>
          <View style={styles.banner}>
            <Text style={styles.bannerTitle}>Came late (automatic)</Text>
            <Text style={styles.bannerBody}>
              Only HR/Admin can excuse or resolve this. Managers and Branch Managers can see it but not act.
            </Text>
          </View>
          <Button
            label="Mark as excused"
            loading={saving}
            onPress={() => {
              void (async () => {
                setSaving(true);
                try {
                  const res = await excuseLateTicket(t.id);
                  if (!res.ok) {
                    Alert.alert('Could not excuse', res.error ?? 'Try again.');
                    return;
                  }
                  const { ticket } = await resolveTicketItem(t.id);
                  setT(ticket);
                } finally {
                  setSaving(false);
                }
              })();
            }}
          />
          <Button label="Resolve ticket" variant="secondary" onPress={resolve} />
        </View>
      ) : t.status === 'contested' ? (
        <View style={{ gap: 10, marginTop: 12, marginBottom: 8 }}>
          <View style={[styles.banner, { backgroundColor: colors.softWarn }]}>
            <Text style={[styles.bannerTitle, { color: colors.warning }]}>Contested</Text>
            <Text style={styles.bannerBody}>
              Worker contested this ticket. Uphold the concern or dismiss it.
            </Text>
          </View>
          <Button label="Uphold" onPress={uphold} />
          <Button label="Dismiss" variant="secondary" onPress={dismiss} />
        </View>
      ) : (
        <View style={{ gap: 10, marginTop: 12, marginBottom: 8 }}>
          <View style={styles.banner}>
            <Text style={styles.bannerTitle}>HR actions</Text>
            <Text style={styles.bannerBody}>
              Worker may Acknowledge (closes) or Contest. You can Resolve early if needed.
            </Text>
          </View>
          <Button label="Resolve ticket" onPress={resolve} />
          <Button
            label="Mark acknowledged (demo)"
            variant="secondary"
            loading={saving}
            onPress={() => {
              void (async () => {
                setSaving(true);
                try {
                  const res = await applyTicketAction(t.id, 'ack', 'Simulated ack · demo');
                  if (!res.ok) {
                    Alert.alert('Update failed', res.error ?? 'Try again.');
                    return;
                  }
                  if (res.usedLive) {
                    Alert.alert('Acknowledged', 'Ack recorded.');
                  } else {
                    Alert.alert('Demo only', 'Sign in to record acknowledgements.');
                  }
                  const { ticket } = await resolveTicketItem(t.id);
                  setT(ticket);
                } finally {
                  setSaving(false);
                }
              })();
            }}
          />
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
  banner: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 12,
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
