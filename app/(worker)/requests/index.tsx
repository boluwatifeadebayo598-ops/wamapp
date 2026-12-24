import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Chip, Icon, Screen, SegmentedControl } from '../../../src/components';
import { type RequestItem } from '../../../src/data/mock';
import { loadWorkerRequestList } from '../../../src/lib/requests';
import { PeriodDropdown, inPeriod, type PeriodValue } from '../../../src/components/RequestFilters';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { ListSkeleton } from '../../../src/components/ListSkeleton';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

type StatusSeg = 'pending' | 'approved' | 'rejected';

function shortDate(submittedAt: string) {
  const m = submittedAt.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return submittedAt.split('·')[0]?.trim() ?? submittedAt;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1]}`;
}

function cardTitle(r: RequestItem) {
  return `${r.type}${r.dates ? ` · ${r.dates}` : ''}`;
}

function cardMeta(r: RequestItem) {
  const bits: string[] = [];
  if (r.detail) bits.push(r.detail.split('·')[0]?.trim() ?? r.detail);
  if (r.branch) bits.push(r.branch);
  return bits.slice(0, 2).join(' · ');
}

export default function WorkerRequestsIndex() {
  useSeenOnFocus(['request', 'location']);
  const router = useRouter();
  const [seg, setSeg] = useState<StatusSeg>('pending');
  const [period, setPeriod] = useState<PeriodValue>('this_month');
  const [rows, setRows] = useState<RequestItem[]>([]);
  const [live, setLive] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();
  const { loading } = useSwrFocus({
    key: TAB_KEYS.requestsWorker,
    load: () => loadWorkerRequestList(),
    tick,
    onData: ({ rows: next, live: isLive, error }) => {
        setLoadError(error ?? null);
        setRows(next);
        setLive(isLive);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  const list = useMemo(() => {
    return rows.filter((r) => r.status === seg && inPeriod(r.submittedAt, period));
  }, [seg, period, rows]);

  return (
    <Screen scroll tabFriendly>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.h}>Requests</Text>
          <Text style={styles.sub}>
            {live ? 'Your requests · live' : 'Your requests only · no team queue'}
          </Text>
        </View>
        <Pressable style={styles.newBtn} onPress={() => router.push('/(worker)/requests/new')}>
          <Icon name="plus" size={16} color="#fff" />
          <Text style={styles.newText}>New</Text>
        </Pressable>
      </View>

      <SegmentedControl
        style={{ marginVertical: 14 }}
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'pending', label: 'Pending' },
          { value: 'approved', label: 'Approved' },
          { value: 'rejected', label: 'Rejected' },
        ]}
      />

      <PeriodDropdown value={period} onChange={setPeriod} />

      <View style={{ gap: 10, marginTop: 4 }}>
        {loading ? (
          <ListSkeleton />
        ) : loadError ? (
          <LoadErrorState error={loadError} onRetry={retry} title="Requests couldn’t load" />
        ) : list.length === 0 ? (
          <Text style={styles.empty}>No requests in this view.</Text>
        ) : (
          list.map((r) => (
            <Pressable
              key={r.id}
              style={styles.card}
              onPress={() => router.push(`/(worker)/requests/${r.id}`)}
            >
              <View style={styles.top}>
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
                <Text style={styles.when}>{shortDate(r.submittedAt)}</Text>
              </View>
              <Text style={styles.title}>{cardTitle(r)}</Text>
              <Text style={styles.meta} numberOfLines={2}>
                {r.dates ? `${r.dates} · ` : ''}
                {cardMeta(r)}
              </Text>
              <View style={styles.footer}>
                <Text style={styles.footerText}>Approver · HR/Admin or CEO</Text>
              </View>
            </Pressable>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4 },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.teal,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  newText: { fontFamily: font.semibold, fontSize: 13, color: '#fff' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.full },
  chipSoft: { backgroundColor: colors.soft },
  chipOn: { backgroundColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  chipTextOn: { color: '#fff' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  when: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  title: { fontFamily: font.bold, fontSize: 15, color: colors.ink, marginTop: 10 },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 4 },
  footer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  footerText: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 20 },
});
