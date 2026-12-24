import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Chip, Screen, ScreenHeader, SegmentedControl } from '../../../src/components';
import type { TicketItem } from '../../../src/data/mock';
import { loadWorkerTicketList } from '../../../src/lib/tickets';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { ListSkeleton } from '../../../src/components/ListSkeleton';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

type Seg = 'open' | 'closed';

export default function WorkerTicketsIndex() {
  useSeenOnFocus(['ticket']);
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromProfile = from === 'profile';
  const [seg, setSeg] = useState<Seg>('open');
  const [rows, setRows] = useState<TicketItem[]>([]);
  const [live, setLive] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();
  const { loading } = useSwrFocus({
    key: TAB_KEYS.ticketsWorker,
    load: () => loadWorkerTicketList(),
    tick,
    onData: ({ rows: next, live: isLive, error }) => {
        setLoadError(error ?? null);
        setRows(next);
        setLive(isLive);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  const list = useMemo(() => {
    if (seg === 'open') return rows.filter((t) => t.status === 'open' || t.status === 'contested');
    return rows.filter((t) => t.status === 'acknowledged' || t.status === 'resolved');
  }, [seg, rows]);

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader
        title="Tickets on me"
        href={fromProfile ? '/(worker)/profile' : '/(worker)/home'}
        replace={fromProfile}
      />
      <Text style={styles.p}>HR-issued · Ack closes · Contest → HR{live ? ' · Live' : ' · Demo'}</Text>
      <SegmentedControl
        style={{ marginVertical: 14 }}
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'open', label: 'Open' },
          { value: 'closed', label: 'Closed' },
        ]}
      />
      {loading ? (
        <ListSkeleton />
      ) : (
        <View style={{ gap: 10 }}>
          {loadError ? (
            <LoadErrorState error={loadError} onRetry={retry} title="Tickets couldn’t load" />
          ) : list.length === 0 ? (
            <Text style={styles.empty}>No tickets here.</Text>
          ) : (
            list.map((t) => (
              <Pressable
                key={t.id}
                style={styles.card}
                onPress={() => router.push(`/(worker)/tickets/${t.id}`)}
              >
                <View style={styles.top}>
                  <Chip
                    label={
                      t.status === 'open'
                        ? 'Awaiting you'
                        : t.status === 'contested'
                          ? 'Contested'
                          : t.status === 'acknowledged'
                            ? 'Acknowledged'
                            : 'Resolved'
                    }
                    tone={
                      t.status === 'open' || t.status === 'contested' ? 'warning' : 'success'
                    }
                  />
                  <Text style={styles.code}>{t.code ?? t.id}</Text>
                </View>
                <Text style={styles.title}>{t.title}</Text>
                <Text style={styles.meta} numberOfLines={2}>
                  {t.category} · {t.severity} · {t.openedAt}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  code: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  title: { fontFamily: font.bold, fontSize: 15, color: colors.ink, marginTop: 10 },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 4 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 20 },
});
