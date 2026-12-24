import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Chip, Icon, Screen, ScreenHeader, SegmentedControl } from '../../../src/components';
import { hrBranchName, type RequestItem } from '../../../src/data/mock';
import { loadHrRequestList } from '../../../src/lib/requests';
import { PeriodDropdown, inPeriod, type PeriodValue } from '../../../src/components/RequestFilters';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { isFromHome } from '../../../src/utils/navOrigin';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { ListSkeleton } from '../../../src/components/ListSkeleton';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

type StatusSeg = 'pending' | 'rejected' | 'approved';

function shortDate(submittedAt: string) {
  const m = submittedAt.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return submittedAt.split('·')[0]?.trim() ?? submittedAt;
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1]}`;
}

function cardMeta(r: RequestItem) {
  const bits: string[] = [];
  if (r.amount) bits.push(r.amount);
  if (r.dates) bits.push(r.dates);
  if (r.branch) bits.push(r.branch);
  if (r.responseNote && r.status !== 'pending') {
    bits.push(r.responseNote.slice(0, 40) + (r.responseNote.length > 40 ? '…' : ''));
  }
  if (bits.length === 0) return r.detail.slice(0, 48);
  return bits.slice(0, 3).join(' · ');
}

export default function RequestsIndex() {
  useSeenOnFocus(['request', 'location']);
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromHome = isFromHome(from);
  const [seg, setSeg] = useState<StatusSeg>('pending');
  const [period, setPeriod] = useState<PeriodValue>('this_month');
  const [allRows, setAllRows] = useState<RequestItem[]>([]);
  const [live, setLive] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();
  const { loading } = useSwrFocus({
    key: TAB_KEYS.requestsOrg,
    load: () => loadHrRequestList(),
    tick,
    onData: ({ rows, live: isLive, error }) => {
        setLoadError(error ?? null);
        setAllRows(rows);
        setLive(isLive);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });

  const list = useMemo(() => {
    let rows = allRows.filter((r) => r.status === seg);
    rows = rows.filter((r) => inPeriod(r.submittedAt, period));
    return rows;
  }, [seg, period, allRows]);

  return (
    <Screen scroll tabFriendly>
      {fromHome ? (
        <ScreenHeader title="Requests" homeHref="/(hr)/home" href="/(hr)/home" replace />
      ) : (
        <Text style={styles.h}>Requests</Text>
      )}
      <View style={styles.branchPill}>
        <Text style={styles.branchPillText}>
          {live ? 'ORG · LIVE' : `${hrBranchName.toUpperCase()} · IKEJA ONLY`}
        </Text>
      </View>
      <SegmentedControl
        style={{ marginVertical: 14 }}
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'pending', label: 'Pending' },
          { value: 'rejected', label: 'Rejected' },
          { value: 'approved', label: 'Approved' },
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
              onPress={() => router.push(`/(hr)/requests/${r.id}`)}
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
                <Text style={styles.when}>
                  {shortDate(r.submittedAt)}
                  {r.status !== 'pending' ? ' · You' : ''}
                </Text>
              </View>
              <Text style={styles.title}>
                {r.type} · {r.workerName}
              </Text>
              <Text style={styles.meta} numberOfLines={2}>
                {cardMeta(r)}
              </Text>
              {r.status !== 'pending' && r.responseNote ? (
                <View style={styles.notePreview}>
                  <Text style={styles.noteLabel}>Response</Text>
                  <Text style={styles.noteText} numberOfLines={2}>
                    {r.responseNote}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  branchPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginTop: 8,
    marginBottom: 4,
  },
  branchPillText: { fontFamily: font.semibold, fontSize: 10, color: colors.teal, letterSpacing: 0.6 },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    ...shadow.card,
  },
  dropdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dropdownLabel: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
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
  notePreview: {
    marginTop: 10,
    backgroundColor: colors.soft,
    borderRadius: radius.sm,
    padding: 10,
  },
  noteLabel: { fontFamily: font.semibold, fontSize: 11, color: colors.teal, marginBottom: 2 },
  noteText: { fontFamily: font.regular, fontSize: 12, color: colors.ink, lineHeight: 17 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 20 },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,28,30,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 4,
  },
  sheetTitle: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  sheetRowOn: { backgroundColor: colors.soft },
  sheetRowText: { fontFamily: font.medium, fontSize: 15, color: colors.ink },
  sheetRowTextOn: { fontFamily: font.semibold, color: colors.teal },
});
