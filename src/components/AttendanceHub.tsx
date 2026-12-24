import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ScreenHeader } from './ScreenHeader';
import { Icon } from './Icon';
import { LoadErrorState } from './LoadErrorState';
import { deptHeadText, LEADERSHIP_DEPT_ID, loadTeamDirectory, type TeamDeptRow, type TeamManagerRole } from '../lib/people';
import { loadAttendanceWindow } from '../lib/attendanceRecords';
import { TAB_KEYS } from '../lib/tabKeys';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { swrFetch } from '../utils/swrCache';
import { colors, font, radius, shadow } from '../theme/tokens';

type Props = {
  /** Department scope source — the same loader (and cache) the Team tab uses. HR/Admin uses the org-wide 'ceo' scope. */
  teamRole: TeamManagerRole;
  /** Cache key for the department list; defaults to the Team tab's key so a visit to Team makes this instant (and back). */
  cacheKey?: string;
  /** Route of this role's attendance log, e.g. "/(ceo)/home/attendance-log" */
  logHref: string;
  homeHref: string;
};

/**
 * Attendance entry for CEO / HR / managers: "My attendance" + the departments in scope (like the Team tab).
 * Tapping a department pushes the log filtered to it, so Back pops straight back to this list.
 */
export function AttendanceHub({ teamRole, cacheKey, logHref, homeHref }: Props) {
  const router = useRouter();
  const [depts, setDepts] = useState<TeamDeptRow[] | null>(null);
  const [scopeLabel, setScopeLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useSwrFocus({
    key: cacheKey ?? TAB_KEYS.team(teamRole),
    load: () => loadTeamDirectory(teamRole),
    tick,
    onData: (dir) => {
      setError(dir.error ?? null);
      setDepts(dir.departments);
      setScopeLabel(dir.branchName || dir.scopeLabel || '');
    },
    onSoftError: (dir) => setError(dir.error ?? null),
  });
  // Warm the 30-day attendance window in parallel so the next screen paints at once.
  React.useEffect(() => {
    void swrFetch(TAB_KEYS.attendanceWindow, loadAttendanceWindow).catch(() => undefined);
  }, []);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(homeHref as never);
  }, [router, homeHref]);

  const open = (q: string) => router.push(`${logHref}?${q}` as never);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.body}>
        <ScreenHeader title="Attendance" onBack={goBack} />
        <Pressable style={styles.card} onPress={() => open('scope=me')} accessibilityRole="button" accessibilityLabel="My attendance">
          <View style={styles.icon}>
            <Icon name="calendar" size={20} color={colors.teal} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>My attendance</Text>
            <Text style={styles.sub}>Your check-in and check-out days</Text>
          </View>
          <Icon name="chevron" size={20} color={colors.muted} />
        </Pressable>

        <Text style={styles.section}>Departments{scopeLabel ? ` · ${scopeLabel}` : ''}</Text>
        <LoadErrorState error={error} onRetry={() => setTick((t) => t + 1)} title="Couldn’t load departments" />
        {depts === null && !error ? <Text style={styles.sub}>Loading departments…</Text> : null}
        {depts && depts.length === 0 && !error ? (
          <View style={styles.empty}>
            <Text style={styles.title}>No departments yet</Text>
            <Text style={styles.sub}>Once departments and people are added, their attendance will show here. Your own days are under My attendance.</Text>
          </View>
        ) : null}
        {(depts ?? []).map((d) => (
          <Pressable
            key={d.id}
            style={styles.card}
            onPress={() => open(`scope=dept&dept=${encodeURIComponent(d.id)}&deptName=${encodeURIComponent(d.name)}`)}
            accessibilityRole="button"
            accessibilityLabel={`${d.name} attendance`}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{d.name}</Text>
              <Text style={styles.sub}>
                {d.id === LEADERSHIP_DEPT_ID
                  ? `CEO, HR/Admin and managers with no department · ${d.count || d.headcount} people`
                  : `${deptHeadText(d)} · ${d.count || d.headcount} people`}
              </Text>
            </View>
            <Icon name="chevron" size={20} color={colors.muted} />
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  body: { padding: 16, paddingBottom: 40 },
  section: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, marginTop: 18, marginBottom: 8, textTransform: 'uppercase' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginTop: 10,
    ...shadow.card,
  },
  empty: { marginTop: 10, padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
});
