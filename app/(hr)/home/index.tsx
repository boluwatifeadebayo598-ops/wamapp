import { useShiftsAction } from '../../../src/hooks/useShiftsAction';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScheduleSummaryCard } from '../../../src/components/ScheduleSummaryCard';
import { AttendanceHomeButton } from '../../../src/components/AttendanceHomeButton';
import { WorkLogHomeButton } from '../../../src/components/WorkLogHomeButton';
import { GeofenceHelp } from '../../../src/components/GeofenceHelp';
import { InviteCeoCard } from '../../../src/components/InviteCeoCard';
import { MyAbsentNotice } from '../../../src/components/MyAbsentNotice';
import { useRouter } from 'expo-router';
import { Avatar, BranchLocationWarning, Icon, OrgAttendanceCard, Screen, DemoGeofenceToggle} from '../../../src/components';
import { useAttendance } from '../../../src/context/AttendanceContext';
import { useOrg } from '../../../src/context/OrgContext';
import {
  hr,
  hrBranchName,
  hrPulse,
  hrQuickActions,
  attendanceForBranches,
} from '../../../src/data/mock';
import { type HomeAttendance } from '../../../src/lib/dashboard';
import { useHomeData } from '../../../src/hooks/useHomeData';
import { colors, font, radius, shadow, layout } from '../../../src/theme/tokens';
import { greetingForHour } from '../../../src/utils/time';
import { pushFromHome } from '../../../src/utils/navOrigin';
import { setPeopleFromProfile } from '../../../src/utils/hrNav';

export default function HrHome() {
  const router = useRouter();
  const withShifts = useShiftsAction('/(hr)', true);
  const a = useAttendance();
  const { hasRemotes } = useOrg();

  const { dash, me, meReady } = useHomeData('hr', {
    name: hr.name,
    initials: hr.initials,
    title: hr.title,
    org: hr.org,
    email: hr.email,
    phone: hr.phone ?? '',
  });

  const pulse = useMemo(() => {
    if (!dash) {
      const base = hrPulse.filter((_, i) => i < 3 || hasRemotes);
      return (!meReady || me.live) ? base.map((p) => ({ ...p, value: '–' })) : base;
    }
    return [
      { ...hrPulse[0], value: String(dash.pendingRequests) },
      { ...hrPulse[1], value: String(dash.openTickets) },
      { ...hrPulse[2], value: String(dash.activationsPending) },
      { ...hrPulse[3], value: String(dash.remotesPending), hidden: !hasRemotes },
    ].filter((p) => !('hidden' in p && p.hidden));
  }, [dash, hasRemotes, me.live, meReady]);

  const actions = hrQuickActions;
  const blocked = !a.insideGeofence && a.status !== 'in';
  const done = a.status === 'done';
  const checkedIn = a.status === 'in';

  const emptyAtt: HomeAttendance = {
    pct: 0,
    present: 0,
    late: 0,
    absent: 0,
    expected: 0,
    label: 'Attendance · Today',
    hint: !meReady || me.live ? 'Loading…' : 'expected today',
  };
  const attStats: HomeAttendance = dash?.attendance ?? (!meReady || me.live ? emptyAtt : attendanceForBranches(['ikeja']));

  const openPulse = (route: string) => {
    // Tab roots: jump tab (Home tab is how you return — no Back needed)
    if (route === '/(hr)/chats') {
      router.navigate(route as never);
      return;
    }
    // Pushed screens: keep a path back to Home
    if (route.includes('activation')) {
      router.push({ pathname: '/(hr)/people/activation', params: { from: 'home' } } as never);
      return;
    }
    if (route.includes('remotes')) {
      router.push({ pathname: '/(hr)/remotes', params: { from: 'home' } } as never);
      return;
    }
    pushFromHome(router, route);
  };

  return (
    <Screen scroll tabFriendly>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.push('/(hr)/notifications')}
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
        <Avatar initials={me.initials} userId={me.profile?.id} uri={me.avatarUrl} onPress={() => router.push('/(hr)/profile')} />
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
            <Text style={styles.locPin}>{!meReady || me.live ? (me.branchName ?? 'Your location') : hrBranchName}</Text>
          </View>
          <View style={styles.branchPill}>
            <Text style={styles.branchPillText}>{!meReady ? 'HR' : me.live ? `HR · ${(me.branchName ?? 'your branch').toUpperCase()}` : 'HR · IKEJA ONLY'}</Text>
          </View>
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
        pct={attStats.pct}
        present={attStats.present}
        late={attStats.late}
        absent={attStats.absent}
        expected={attStats.expected}
        label={attStats.label}
        hint={attStats.hint}
        onPress={() => pushFromHome(router, '/(hr)/home/attendance-log')}
      />

      <View style={styles.pulseHead}>
        <Text style={styles.sectionRow}>HR pulse</Text>
        <Text style={styles.today}>Today</Text>
      </View>
      <View style={styles.pulseRow}>
        {pulse.map((p, i) => (
          <Pressable
            key={p.id}
            style={[styles.pulseCard, i === 0 && styles.pulseTeal]}
            onPress={() => openPulse(p.route)}
          >
            <Text
              style={[
                styles.pulseValue,
                p.tone === 'danger' && { color: colors.danger },
                p.tone === 'warning' && { color: colors.warning },
                i === 0 && { color: '#fff' },
              ]}
            >
              {p.value}
            </Text>
            <Text style={[styles.pulseLabel, i === 0 && { color: 'rgba(255,255,255,0.9)' }]}>
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <BranchLocationWarning editRoute="/(hr)/setup/location" />

      <InviteCeoCard />
      <AttendanceHomeButton href="/(hr)/home/attendance-log" />

      <WorkLogHomeButton href="/(hr)/home/work-log" />
      <ScheduleSummaryCard href="/(hr)/work-hours" fromHome />

      <Text style={styles.section}>Quick actions</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.qaRow}
      >
        {withShifts(actions).map((q) => (
          <Pressable key={q.id} style={styles.qa} onPress={() => pushFromHome(router, q.route)}>
            <View style={styles.qaIcon}>
              <Icon name={q.icon} size={18} color={colors.teal} />
            </View>
            <Text style={styles.qaText}>{q.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.tip}>
        <Text style={styles.tipTitle}>✦ Lean home</Text>
        <Text style={styles.tipBody}>
          Pulse cards replace a bulky “needs attention” dump. Drill into Requests, Tickets, Invites,
          or Remotes from the cards above.
        </Text>
      </View>

      <DemoGeofenceToggle />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, marginTop: 4 },
  bell: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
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
  branchPill: {
    marginTop: 6,
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  branchPillText: { fontFamily: font.semibold, fontSize: 10, color: colors.teal, letterSpacing: 0.5 },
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
  pulseHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: layout.sectionGap - layout.cardGap,
    marginBottom: layout.headingGap,
  },
  today: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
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
  qaText: { fontFamily: font.semibold, fontSize: 12, color: colors.ink, textAlign: 'center' },
  tip: {
    backgroundColor: colors.softGold,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E8D9A8',
  },
  tipTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.warning },
  tipBody: { fontFamily: font.regular, fontSize: 12, color: '#92400E', marginTop: 4, lineHeight: 17 },
  geoToggle: { paddingVertical: 12, alignItems: 'center' },
  geoToggleText: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
});
