import { useShiftsAction } from '../../../src/hooks/useShiftsAction';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScheduleSummaryCard } from '../../../src/components/ScheduleSummaryCard';
import { AttendanceHomeButton } from '../../../src/components/AttendanceHomeButton';
import { WorkLogHomeButton } from '../../../src/components/WorkLogHomeButton';
import { GeofenceHelp } from '../../../src/components/GeofenceHelp';
import { MyAbsentNotice } from '../../../src/components/MyAbsentNotice';
import { useRouter } from 'expo-router';
import { BranchComparisonCard } from '../../../src/components/BranchComparisonCard';
import { Avatar, BranchLocationWarning, Icon, OrgAttendanceCard, Screen, DemoGeofenceToggle} from '../../../src/components';
import { useAttendance } from '../../../src/context/AttendanceContext';
import { useOrg } from '../../../src/context/OrgContext';
import {
  ceo,
  orgAttendance,
  orgPulse,
  quickActions,
} from '../../../src/data/mock';
import { type HomeAttendance } from '../../../src/lib/dashboard';
import { useHomeData } from '../../../src/hooks/useHomeData';
import { colors, font, radius, shadow, layout } from '../../../src/theme/tokens';
import { greetingForHour } from '../../../src/utils/time';
import { pushFromHome } from '../../../src/utils/navOrigin';

export default function CeoHome() {
  const router = useRouter();
  const withShifts = useShiftsAction('/(ceo)', true);
  const a = useAttendance();
  const { hasRemotes, orgMode } = useOrg();
  const actions = quickActions.filter((q) => {
    if (q.id === 'qa4' && !hasRemotes) return false;
    if (q.id === 'qa3' && orgMode === 'single') return false;
    return true;
  });

  const { dash, me, meReady } = useHomeData('ceo', {
    name: ceo.name,
    initials: ceo.initials,
    title: ceo.title,
    org: ceo.org,
    email: ceo.email,
    phone: ceo.phone,
  });

  const emptyAtt: HomeAttendance = { pct: 0, present: 0, late: 0, absent: 0, expected: 0 };
  const attFallback: HomeAttendance = (!meReady || me.live)
    ? emptyAtt
    : orgMode === 'single'
      ? { pct: 97, present: 22, late: 1, absent: 1, expected: 24 }
      : { ...orgAttendance };
  const att: HomeAttendance = dash?.attendance ?? attFallback;
  const pulse = dash
    ? [
        { ...orgPulse[0], value: String(dash.pendingRequests) },
        { ...orgPulse[1], value: String(dash.openTickets) },
        { ...orgPulse[2], value: String(dash.attendance.late) },
      ]
    : (!meReady || me.live)
      ? [
          { ...orgPulse[0], value: '–' },
          { ...orgPulse[1], value: '–' },
          { ...orgPulse[2], value: '–' },
        ]
      : orgMode === 'single'
        ? [
            { ...orgPulse[0], value: '2' },
            { ...orgPulse[1], value: '1' },
            { ...orgPulse[2], value: '1' },
          ]
        : orgPulse;
  const blocked = !a.insideGeofence && a.status !== 'in';
  const done = a.status === 'done';
  const checkedIn = a.status === 'in';

  return (
    <Screen scroll tabFriendly>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.push('/(ceo)/notifications')}
          hitSlop={10}
          accessibilityLabel="Notifications"
          style={styles.bell}
        >
          <Icon name="bell" size={24} color={colors.ink} />
          {!(me?.live || dash?.live) ? <View style={styles.bellDot} /> : null}
        </Pressable>
        <View style={{ flex: 1, paddingHorizontal: 10 }}>
          <Text style={styles.greet}>{greetingForHour()}</Text>
          <Text style={styles.name}>{me.name}</Text>
        </View>
        <Avatar initials={me.initials} userId={me.profile?.id} uri={me.avatarUrl} onPress={() => router.push('/(ceo)/profile')} />
      </View>

      <View style={styles.circleWrap}>
        <Pressable
          onPress={a.toggleCheck}
          disabled={a.busy}
          accessibilityRole="button"
          accessibilityLabel={a.circleLabel}
          accessibilityState={{ busy: a.busy, disabled: a.busy || done }}
          style={({ pressed }) => [
            styles.circle,
            checkedIn && styles.circleOut,
            done && styles.circleDone,
            blocked && styles.circleBlocked,
            a.busy && { opacity: 0.75 },
            pressed && { transform: [{ scale: 0.98 }] },
          ]}
        >
          {done ? (
            <>
              <Text style={styles.circleLabelDone}>Done for today</Text>
              <Text style={styles.circleShift}>{a.circleSub}</Text>
            </>
          ) : (
            <>
              <Text style={styles.circleLabel}>{a.circleLabel}</Text>
              {blocked ? <Text style={styles.blockedSub}>Blocked</Text> : null}
              {checkedIn ? <Text style={styles.circleShiftLight}>{a.circleSub}</Text> : null}
            </>
          )}
          {done ? (
            <View style={styles.checkBadge}>
              <Icon name="check" size={14} color="#fff" />
            </View>
          ) : null}
        </Pressable>

        <View style={styles.locCaption}>
          <View style={styles.locRow}>
            <Icon name="map" size={16} color={colors.teal} />
            <Text style={styles.locPin}>{me.branchName ?? me.org ?? 'Your location'}</Text>
          </View>
          {orgMode === 'single' ? (
            <View style={styles.singlePill}>
              <Text style={styles.singlePillText}>SINGLE-LOCATION ORG</Text>
            </View>
          ) : null}
          {blocked ? (
            <Text style={styles.outGeo}>● Outside geofence · cannot check in</Text>
          ) : (
            <Text style={styles.circleSub}>
              {done
                ? `● Day complete · ${a.branchLabel}`
                : checkedIn
                  ? `● On site · ${a.branchLabel}`
                  : `● Inside geofence · ${a.branchLabel}`}
            </Text>
          )}
        </View>

        {blocked ? (
          <View style={styles.warnBanner}>
            <Icon name="alert" size={18} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text style={styles.warnTitle}>{`Outside ${a.branchLabel} geofence`}</Text>
              <Text style={styles.warnBody}>
                {!meReady || me.live
                  ? 'Move closer to the work location to check in.'
                  : 'About 1.2 km away. Move closer to the work location to check in.'}
              </Text>
              <GeofenceHelp />
            </View>
          </View>
        ) : null}
      </View>

      <MyAbsentNotice />

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Check-in</Text>
          <Text style={styles.statValue}>{a.checkInLabel === '—' ? '--:--' : a.checkInLabel}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Check-out</Text>
          <Text style={styles.statValue}>
            {a.checkOutLabel === '—' ? '--:--' : a.checkOutLabel}
          </Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Time spent</Text>
          <Text
            style={[
              styles.statValue,
              (checkedIn || done) && { color: colors.teal, fontFamily: font.bold },
            ]}
          >
            {a.timeSpentLabel}
          </Text>
        </View>
      </View>

      <OrgAttendanceCard
        pct={att.pct}
        present={att.present}
        late={att.late}
        absent={att.absent}
        expected={att.expected}
        label={att.label}
        hint={att.hint}
        onPress={() => pushFromHome(router, '/(ceo)/home/attendance-log')}
      />

      <View style={styles.pulseRow}>
        {pulse.map((p) => (
          <Pressable
            key={p.id}
            style={[styles.pulseCard, p.id === 'p1' && styles.pulseTeal]}
            onPress={() => pushFromHome(router, p.route)}
          >
            <Text
              style={[
                styles.pulseValue,
                p.tone === 'danger' && { color: colors.danger },
                p.tone === 'warning' && { color: colors.warning },
                p.id === 'p1' && { color: '#fff' },
                p.id === 'p2' && { color: colors.gold },
              ]}
            >
              {p.value}
            </Text>
            <Text style={[styles.pulseLabel, p.id === 'p1' && { color: 'rgba(255,255,255,0.9)' }]}>
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <BranchLocationWarning editRoute="/(ceo)/locations/edit" />

      <AttendanceHomeButton href="/(ceo)/home/attendance-log" />

      <WorkLogHomeButton href="/(ceo)/home/work-log-team" team />
      <ScheduleSummaryCard href="/(ceo)/work-hours" fromHome />

      <BranchComparisonCard onOpenBranch={(id) =>
          router.push({ pathname: '/(ceo)/team/branch/[branchId]', params: { branchId: id, returnTo: '/(ceo)/home' } } as never)
        } />

      <Text style={styles.section}>Quick actions</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.qaRow}
      >
        {withShifts(actions).map((q) => (
          <Pressable key={q.id} style={styles.qa} onPress={() => pushFromHome(router, q.route)}>
            <View style={styles.qaIcon}>
              <Icon
                name={
                  q.id === 'qa1'
                    ? 'user'
                    : q.id === 'qa2'
                      ? 'users'
                      : q.id === 'qa3'
                        ? 'building'
                        : q.id === 'qa4'
                          ? 'map'
                          : q.id === 'qa6'
                            ? 'clipboard'
                            : q.id === 'qa7'
                              ? 'clock'
                              : 'megaphone'
                }
                size={18}
                color={colors.teal}
              />
            </View>
            <Text style={styles.qaText}>{q.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <DemoGeofenceToggle />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 4 },
  bell: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
    borderWidth: 1.5,
    borderColor: colors.bg,
  },
  greet: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  name: { fontFamily: font.bold, fontSize: 20, color: colors.ink, letterSpacing: -0.3 },
  circleWrap: { alignItems: 'center', marginVertical: 18 },
  circle: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.success, // Check in = green
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.circle,
  },
  circleOut: { backgroundColor: colors.gold }, // Check out = the app's gold/amber accent
  circleDone: {
    backgroundColor: colors.surface,
    borderWidth: 6,
    borderColor: colors.line, // Done for today = neutral
  },
  circleBlocked: { backgroundColor: '#9CA3AF' },
  circleLabel: { color: '#fff', fontFamily: font.bold, fontSize: 26, letterSpacing: -0.4 },
  circleLabelDone: { color: colors.muted, fontFamily: font.bold, fontSize: 24, letterSpacing: -0.4 },
  blockedSub: { color: 'rgba(255,255,255,0.9)', fontFamily: font.medium, fontSize: 13, marginTop: 4 },
  circleShift: { color: colors.muted, fontFamily: font.medium, fontSize: 13, marginTop: 6 },
  circleShiftLight: {
    color: 'rgba(255,255,255,0.85)',
    fontFamily: font.medium,
    fontSize: 12,
    marginTop: 6,
  },
  checkBadge: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.surface,
  },
  locCaption: { alignItems: 'center', marginTop: 14, gap: 4, width: '100%' },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locPin: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  singlePill: {
    marginTop: 8,
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  singlePillText: { fontFamily: font.semibold, fontSize: 10, color: colors.teal, letterSpacing: 0.5 },
  circleSub: { fontFamily: font.medium, fontSize: 12, color: colors.success },
  outGeo: { fontFamily: font.medium, fontSize: 12, color: colors.danger },
  warnBanner: {
    marginTop: 14,
    width: '100%',
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.softOrange,
    borderRadius: radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDBA74',
  },
  warnTitle: { fontFamily: font.semibold, fontSize: 13, color: '#9A3412' },
  warnBody: { fontFamily: font.regular, fontSize: 12, color: '#9A3412', marginTop: 2, lineHeight: 17 },
  stats: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 16,
    marginBottom: 14,
    ...shadow.card,
  },
  stat: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, backgroundColor: colors.line },
  statLabel: {
    fontFamily: font.medium,
    fontSize: 11,
    color: colors.muted,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statValue: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  attendanceCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 12,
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
  pulseRow: { flexDirection: 'row', gap: 8, marginBottom: layout.cardGap },
  pulseCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    minHeight: 72,
    justifyContent: 'center',
  },
  pulseTeal: { backgroundColor: colors.tealDark, borderColor: colors.tealDark },
  pulseValue: { fontFamily: font.bold, fontSize: 18, color: colors.teal },
  pulseLabel: {
    fontFamily: font.medium,
    fontSize: 10,
    color: colors.muted,
    marginTop: 4,
    textAlign: 'center',
  },
  // Section heading: sits layout.sectionGap below the previous card (cards carry layout.cardGap themselves).
  section: {
    fontFamily: font.semibold,
    fontSize: 14,
    color: colors.ink,
    marginTop: layout.sectionGap - layout.cardGap,
    marginBottom: layout.headingGap,
  },
  // Same heading inside a row that already carries its own top / bottom margin (pulseHead).
  sectionRow: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  qaRow: { gap: 10, paddingBottom: layout.cardGap },
  qa: {
    width: 88,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 8,
  },
  qaIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qaText: { fontFamily: font.semibold, fontSize: 12, color: colors.ink },
  geoToggle: { paddingVertical: 12, alignItems: 'center' },
  geoToggleText: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
});
