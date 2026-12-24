import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import type { ComplaintItem } from '../../../src/data/mock';
import { loadWorkerComplaintList } from '../../../src/lib/tickets';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';

export default function WorkerComplaintsIndex() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromProfile = from === 'profile' || from == null;
  const [list, setList] = useState<ComplaintItem[]>([]);
  const [live, setLive] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const retry = () => setTick((t) => t + 1);
  // Cache-first: the last list paints on the first frame, refreshed behind it (spinner only on the very first open).
  const { loading } = useSwrFocus<Awaited<ReturnType<typeof loadWorkerComplaintList>>>({
    key: 'complaints.worker',
    load: loadWorkerComplaintList,
    tick,
    onData: (d) => {
      setLoadError(d.error ?? null);
      setList(d.rows);
      setLive(d.live);
    },
    onSoftError: (d) => setLoadError(d.error ?? null),
  });

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader
        title="Complaints"
        href="/(worker)/profile"
        replace={fromProfile}
        right={
          <Pressable style={styles.newBtn} onPress={() => router.push('/(worker)/complaints/compose')}>
            <Icon name="plus" size={14} color="#fff" />
            <Text style={styles.newText}>New</Text>
          </Pressable>
        }
      />
      <Text style={styles.p}>Worker → HR / CEO{live ? ' · Live' : ' · Demo'}</Text>

      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 20 }} />
      ) : (
        <View style={{ gap: 10, marginTop: 14 }}>
          <LoadErrorState error={loadError} onRetry={retry} title="Complaints couldn’t load" />
          {!loadError && list.length === 0 ? <Text style={{ fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', marginVertical: 24 }}>No complaints yet.</Text> : null}
          {list.map((c) => (
            <Pressable
              key={c.id}
              style={styles.card}
              onPress={() => router.push(`/(worker)/complaints/${c.id}`)}
            >
              <View style={styles.top}>
                <Chip
                  label={c.status === 'open' ? 'Open' : 'Responded'}
                  tone={c.status === 'open' ? 'warning' : 'success'}
                />
                <Text style={styles.meta}>
                  {c.code ?? c.id} · {c.age ?? ''}
                </Text>
              </View>
              <Text style={styles.title}>{c.title}</Text>
              <Text style={styles.sub}>
                To {c.directedTo === 'hr' ? 'HR' : c.directedTo === 'ceo' ? 'CEO' : c.directedTo === 'bm' ? 'Manager' : c.directedTo === 'both' ? 'CEO + HR' : 'HOD'}
                {c.status === 'open' ? ' · awaiting response' : ' responded'}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.info}>
        <Icon name="info" size={16} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={styles.infoTitle}>Tickets vs Complaints</Text>
          <Text style={styles.infoBody}>
            Tickets come down (HR → you). Complaints go up (you → HR/CEO/HOD).
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.teal,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  newText: { fontFamily: font.semibold, fontSize: 12, color: '#fff' },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  title: { fontFamily: font.bold, fontSize: 15, color: colors.ink, marginTop: 10 },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 4 },
  info: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
    backgroundColor: colors.softGold,
    borderRadius: radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E8D5A8',
  },
  infoTitle: { fontFamily: font.semibold, fontSize: 13, color: '#92400E' },
  infoBody: { fontFamily: font.regular, fontSize: 12, color: '#92400E', marginTop: 2, lineHeight: 17 },
});
