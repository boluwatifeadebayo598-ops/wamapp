import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { Chip } from './Chip';
import { LoadErrorState } from './LoadErrorState';
import { STATUS_STYLE } from './attendanceStatus';
import {
  addDays,
  absentReasonHelp,
  absentReasonLabel,
  countDays,
  fetchAttendanceRecords,
  formatDay,
  orgTime,
  orgToday,
  outText,
  type AttendanceRecord,
  type AttendanceResult,
  type AttendanceWindow,
} from '../lib/attendanceRecords';
import { hasLiveSession } from '../lib/session';
import { getOrgPerson } from '../lib/people';
import { TAB_KEYS } from '../lib/tabKeys';
import { swrFetch, swrPeek, swrReadPersisted } from '../utils/swrCache';
import { colors, font, radius, shadow } from '../theme/tokens';
import { useLoadError } from '../hooks/useLoadError';
import { useOrgTimeZone } from '../hooks/useOrgTimeZone';

const HISTORY_DAYS = 90;

/**
 * One person's day-by-day attendance (Team / People > person > Attendance History).
 * Same truth as the Attendance log (SQL attendance_records): On time / Late / Excused / Holiday / Absent, with the reason when a
 * day is Absent because of a missing clock-out or a clock-out without a clock-in (SQL 055).
 * Paints at once from what the phone already has (the prefetched 30-day window, then this person's last 90 days), no spinner.
 */
export function WorkerAttendanceHistory({
  workerId,
  backHref,
}: {
  workerId: string;
  backHref?: string;
}) {
  const id = String(workerId);
  const key = `att.person90.${id}`;
  const [name, setName] = useState('Worker');
  useOrgTimeZone(); // re-render when the company zone is known / changes
  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  const [records, setRecords] = useState<AttendanceRecord[]>(() => {
    const own = swrPeek<AttendanceResult>(key)?.value;
    if (own && !own.error) return own.records;
    const win = swrPeek<AttendanceWindow>(TAB_KEYS.attendanceWindow)?.value;
    return win ? win.records.filter((r) => r.userId === id) : [];
  });
  const [ready, setReady] = useState(() => records.length > 0 || swrPeek(key) != null);
  const [live, setLive] = useState(() => records.length > 0);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    void (async () => {
      const to = orgToday();
      const q = { from: addDays(to, -(HISTORY_DAYS - 1)), to, personId: id };
      // device copy from the last visit (only if memory had nothing)
      if (!swrPeek(key)) {
        const saved = await swrReadPersisted<AttendanceResult>(key);
        if (!cancelled && saved && !saved.error && saved.records.length) {
          setRecords(saved.records);
          setLive(true);
          setReady(true);
        }
      }
      const [{ person }, liveSession, res] = await Promise.all([
        getOrgPerson(id),
        hasLiveSession(),
        swrFetch(key, () => fetchAttendanceRecords(q)),
      ]);
      if (cancelled) return;
      if (person?.name) setName(person.name);
      setLive(liveSession);
      if (res.error) setLoadError(res.error);
      else {
        setLoadError(null);
        setRecords(res.records);
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tick, setLoadError]);

  const counts = useMemo(() => countDays(records), [records]);
  const rows = useMemo(
    () => records.filter((r) => r.status !== 'pending').sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)),
    [records],
  );

  const summary = !ready
    ? ' '
    : !live
      ? 'Sign in live to load attendance for this person.'
      : loadError && rows.length === 0
        ? 'Could not load attendance.'
        : rows.length
          ? `Last ${HISTORY_DAYS} days · ${counts.present + counts.late} present · ${counts.late} late · ${counts.absent} absent`
          : 'No attendance days to show yet.';

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Attendance history" href={backHref as never} />
      <Text style={styles.h}>{name}</Text>
      <Text style={styles.p}>{summary}</Text>
      {counts.noClockOut + counts.noClockIn > 0 ? (
        <Text style={styles.reasonSummary}>
          Absent includes {counts.noClockOut} day{counts.noClockOut === 1 ? '' : 's'} with no clock-out and {counts.noClockIn} clock-out
          without clock-in.
        </Text>
      ) : null}

      <View style={styles.summary}>
        <Chip label={live ? 'Live' : ready ? 'Demo' : '…'} tone={live ? 'teal' : 'neutral'} />
        <Text style={styles.meta}>Profile UUID scoped · not org-wide</Text>
      </View>

      {ready ? <LoadErrorState error={loadError} onRetry={retry} hasData={rows.length > 0} title="Attendance couldn’t load" /> : null}

      {ready && live && rows.length === 0 && !loadError ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Empty calendar</Text>
          <Text style={styles.emptyBody}>No attendance days yet. That is fine.</Text>
        </View>
      ) : null}

      {rows.slice(0, HISTORY_DAYS).map((r) => {
        const st = STATUS_STYLE[r.status];
        const reason = absentReasonLabel(r.status, r.absentReason);
        return (
          <View key={`${r.day}-${r.userId}`} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.day}>
                {r.dayName.slice(0, 3)} · {formatDay(r.day)}
              </Text>
              <Text style={styles.times}>
                In {orgTime(r.firstIn)}  ·  Out {outText(r, orgTime)}
                {r.lateMinutes && (r.status === 'late' || r.status === 'excused') ? `  ·  ${r.lateMinutes} min late` : ''}
                {r.status === 'holiday' && r.holidayName ? `  ·  ${r.holidayName}` : ''}
              </Text>
              {reason ? (
                <Text style={styles.reason} accessibilityLabel={`${reason}. ${absentReasonHelp(r.status, r.absentReason)}`}>
                  {reason}
                </Text>
              ) : null}
            </View>
            <View style={[styles.pill, { backgroundColor: st.bg }]}>
              <Text style={[styles.pillText, { color: st.fg }]}>{st.label}</Text>
            </View>
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginBottom: 4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 14, lineHeight: 18 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  reasonSummary: { fontFamily: font.medium, fontSize: 12, color: colors.danger, marginBottom: 10, lineHeight: 17 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  day: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  times: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 3 },
  reason: { fontFamily: font.semibold, fontSize: 12, color: colors.danger, marginTop: 2 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full },
  pillText: { fontFamily: font.semibold, fontSize: 12 },
  empty: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 12,
    ...shadow.card,
  },
  emptyTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, lineHeight: 18 },
});
