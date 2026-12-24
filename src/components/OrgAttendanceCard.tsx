import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, shadow, layout } from '../theme/tokens';

export type OrgAttendanceCardProps = {
  pct: number;
  present: number;
  late: number;
  absent: number;
  expected: number;
  label?: string;
  hint?: string;
  onPress?: () => void;
};

export function OrgAttendanceCard({
  pct,
  present,
  late,
  absent,
  expected,
  label = 'Org attendance · Today',
  hint = 'expected on site',
  onPress,
}: OrgAttendanceCardProps) {
  const body = (
    <>
      <View style={styles.attTop}>
        <View>
          <Text style={styles.attPct}>{pct}%</Text>
          <Text style={styles.attLabel}>{label}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.attCount}>
            {present + late} / {expected}
          </Text>
          <Text style={styles.attHint}>{hint}</Text>
        </View>
      </View>
      <View style={styles.bar}>
        <View style={[styles.barSeg, { flex: Math.max(present, 0.001), backgroundColor: colors.teal }]} />
        <View style={[styles.barSeg, { flex: Math.max(late, 0.001), backgroundColor: colors.gold }]} />
        <View style={[styles.barSeg, { flex: Math.max(absent, 0.001), backgroundColor: colors.line }]} />
      </View>
      <View style={styles.legend}>
        <View style={styles.legItem}>
          <View style={[styles.swatch, { backgroundColor: colors.teal }]} />
          <Text style={styles.leg}>Present {present}</Text>
        </View>
        <View style={styles.legItem}>
          <View style={[styles.swatch, { backgroundColor: colors.gold }]} />
          <Text style={[styles.leg, { color: colors.gold }]}>Late {late}</Text>
        </View>
        <View style={styles.legItem}>
          <View style={[styles.swatch, { backgroundColor: colors.line }]} />
          <Text style={[styles.leg, { color: colors.muted }]}>Absent {absent}</Text>
        </View>
      </View>
    </>
  );

  if (onPress) {
    return (
      <Pressable style={styles.attendanceCard} onPress={onPress}>
        {body}
      </Pressable>
    );
  }

  return <View style={styles.attendanceCard}>{body}</View>;
}

const styles = StyleSheet.create({
  attendanceCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: layout.cardGap,
    ...shadow.card,
  },
  attTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  attPct: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  attLabel: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  attCount: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  attHint: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 14 },
  barSeg: { height: 10 },
  legend: { flexDirection: 'row', gap: 14, marginTop: 10, flexWrap: 'wrap' },
  legItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  leg: { fontFamily: font.medium, fontSize: 11, color: colors.teal },
});
