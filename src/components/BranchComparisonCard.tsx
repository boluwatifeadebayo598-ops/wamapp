import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useOrg } from '../context/OrgContext';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { loadBranchComparison, type BranchCompareRow } from '../lib/branchComparison';
import { shouldShowBranchComparison } from '../lib/branchRule';
import { knownBranchCountSync } from '../lib/orgInfo';
import { swrFetch, swrPeek } from '../utils/swrCache';
import { colors, font, layout, radius, shadow } from '../theme/tokens';

const RANGES = [7, 30] as const;

/**
 * Compare branches side by side: attendance %, late rate, open tickets, headcount.
 *
 * Never renders ANYTHING (not even a spinner) unless the organisation is known to have 2+ branches. That is decided
 * synchronously from the cached org info (OrgContext.branchCount, or the persisted copy of it), so a single-location
 * company never sees a flash. While the count is still unknown (very first launch, nothing cached) it also renders nothing.
 */
export function BranchComparisonCard({ onOpenBranch }: { onOpenBranch?: (branchId: string) => void }) {
  const { branchCount } = useOrg();
  const count = branchCount ?? knownBranchCountSync();
  if (!shouldShowBranchComparison(count)) return null;
  return <BranchComparisonTable onOpenBranch={onOpenBranch} />;
}

function BranchComparisonTable({ onOpenBranch }: { onOpenBranch?: (branchId: string) => void }) {
  const [days, setDays] = useState<number>(30);
  const [rows, setRows] = useState<BranchCompareRow[]>([]);
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Warm the other range too, so the 7d / 30d toggle is instant.
  useEffect(() => {
    for (const d of RANGES) {
      const key = `branch.compare.${d}`;
      if (!swrPeek(key)?.fresh) void swrFetch(key, () => loadBranchComparison(d)).catch(() => undefined);
    }
  }, []);

  // Cached numbers paint at once (no spinner on re-focus); the refresh happens behind them.
  const { loading } = useSwrFocus({
    key: `branch.compare.${days}`,
    load: () => loadBranchComparison(days),
    staleMs: 60_000,
    onData: (r) => {
      setRows(r.rows);
      setLive(r.live);
      setError(r.error ?? null);
    },
    onSoftError: (r) => setError(r.error ?? null),
  });

  if (!live) return null;
  // Count said 2+, but the server disagrees (e.g. a branch was just removed): hide rather than show a one-row comparison.
  if (!loading && !error && rows.length < 2) return null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>Branch comparison</Text>
        <View style={styles.ranges}>
          {RANGES.map((d) => (
            <Pressable key={d} onPress={() => setDays(d)} style={[styles.range, days === d && styles.rangeOn]}>
              <Text style={[styles.rangeText, days === d && styles.rangeTextOn]}>{d}d</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginVertical: 12 }} />
      ) : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : (
        <>
          <View style={[styles.row, styles.hdr]}>
            <Text style={[styles.c0, styles.hText]}>Branch</Text>
            <Text style={[styles.c, styles.hText]}>In</Text>
            <Text style={[styles.c, styles.hText]}>Late</Text>
            <Text style={[styles.c, styles.hText]}>Tix</Text>
            <Text style={[styles.c, styles.hText]}>Staff</Text>
          </View>
          {rows.map((r) => (
            <Pressable
              key={r.branchId}
              style={styles.row}
              disabled={!onOpenBranch}
              onPress={() => onOpenBranch?.(r.branchId)}
            >
              <Text style={styles.c0} numberOfLines={1}>
                {r.branchName}
              </Text>
              <Text style={[styles.c, { color: colors.teal }]}>{r.attendancePct}%</Text>
              <Text style={[styles.c, r.lateRatePct >= 20 && { color: colors.danger }]}>{r.lateRatePct}%</Text>
              <Text style={styles.c}>{r.openTickets}</Text>
              <Text style={styles.c}>{r.headcount}</Text>
            </Pressable>
          ))}
          <Text style={styles.foot}>
            In = attendance on working days · Late = late share of clock-ins · Tix = open tickets · last {days} days
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: layout.cardGap,
    ...shadow.card,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  ranges: { flexDirection: 'row', gap: 6 },
  range: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, borderWidth: 1, borderColor: colors.line },
  rangeOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  rangeText: { fontFamily: font.medium, fontSize: 12, color: colors.ink },
  rangeTextOn: { color: '#fff' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  hdr: { borderTopWidth: 0, paddingVertical: 4 },
  hText: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  c0: { flex: 1.6, fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  c: { flex: 0.8, textAlign: 'right', fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  err: { fontFamily: font.regular, fontSize: 12, color: colors.danger, lineHeight: 18 },
  foot: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 8, lineHeight: 16 },
});
