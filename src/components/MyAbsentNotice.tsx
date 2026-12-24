import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import {
  absentReasonHelp,
  absentReasonLabel,
  formatDay,
  latestOwnAbsence,
  loadAttendanceWindow,
  orgToday,
  type AttendanceWindow,
} from '../lib/attendanceRecords';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { TAB_KEYS } from '../lib/tabKeys';
import { colors, font, radius } from '../theme/tokens';
import { useOrgTimeZone } from '../hooks/useOrgTimeZone';

/**
 * Home: tells the signed-in person when one of their last 3 days was closed as Absent because of a missing clock-out or a
 * clock-out without a clock-in (SQL 055). Reads the attendance window the app already prefetches (same cache key as the
 * Attendance log), so it paints with the cache and shows nothing, never a spinner, while there is nothing to say.
 */
export function MyAbsentNotice() {
  const tz = useOrgTimeZone();
  const [win, setWin] = useState<AttendanceWindow | null>(null);
  useSwrFocus<AttendanceWindow>({
    key: TAB_KEYS.attendanceWindow,
    load: loadAttendanceWindow,
    staleMs: 60_000,
    onData: (data) => setWin(data),
    onSoftError: () => {},
  });
  const rec = win ? latestOwnAbsence(win.records, orgToday(tz), 3) : null;
  if (!rec) return null;
  const label = absentReasonLabel(rec.status, rec.absentReason);
  const help = absentReasonHelp(rec.status, rec.absentReason);
  if (!label) return null;
  return (
    <View style={styles.box} accessibilityRole="alert" accessibilityLabel={`${formatDay(rec.day)} is marked Absent. ${label}. ${help ?? ''}`}>
      <Icon name="alert" size={18} color={colors.danger} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>
          {rec.dayName} {formatDay(rec.day)} · Absent
        </Text>
        <Text style={styles.reason}>{label}</Text>
        {help ? <Text style={styles.help}>{help}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.rejectedBg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    marginBottom: 12,
  },
  title: { fontFamily: font.semibold, fontSize: 13, color: colors.danger },
  reason: { fontFamily: font.semibold, fontSize: 12, color: colors.ink, marginTop: 2 },
  help: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
});
