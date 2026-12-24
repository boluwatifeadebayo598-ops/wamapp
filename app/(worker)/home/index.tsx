import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AttendanceHomeButton } from '../../../src/components/AttendanceHomeButton';
import { WorkLogHomeButton } from '../../../src/components/WorkLogHomeButton';
import { GeofenceHelp } from '../../../src/components/GeofenceHelp';
import { MyAbsentNotice } from '../../../src/components/MyAbsentNotice';
import { useRouter } from 'expo-router';
import { Avatar, Icon, OrgAttendanceCard, Screen, DemoGeofenceToggle} from '../../../src/components';
import { useAttendance } from '../../../src/context/AttendanceContext';
import {
  worker,
  workerPulse,
  workerQuickActions,
  personalAttendance,
  standingLabel,
} from '../../../src/data/mock';
import { useHomeData } from '../../../src/hooks/useHomeData';
import { colors, font, radius, shadow, layout } from '../../../src/theme/tokens';
import { greetingForHour } from '../../../src/utils/time';
import { pushFromHome } from '../../../src/utils/navOrigin';

export default function WorkerHome() {
  const router = useRouter();
  const a = useAttendance();
  const blocked = !a.insideGeofence && a.status !== 'in';
  const done = a.status === 'done';
  const checkedIn = a.status === 'in';

  const { dash, me, meReady } = useHomeData('worker', {
    name: worker.name,
    initials: worker.initials,
    title: worker.title,
    org: worker.org,
    email: worker.email,
    phone: worker.phone ?? '',
  });

  const attMine = dash?.attendance ?? ((!meReady || me.live)
    ? { pct: 0, present: 0, late: 0, absent: 0, expected: 0, label: 'Your attendance', hint: 'Loading…' }
    : personalAttendance(worker.workerId));

  const pulse = useMemo(() => {
    if (!dash) {
      if (!meReady || me.live) {
        return workerPulse.map((p) => ({
          ...p,
          value: '–',
        }));
      }
      return workerPulse.map((p) => ({ ...p }));
    }
    return [
      { ...workerPulse[0], value: String(dash.pendingRequests) },
      { ...workerPulse[1], value: String(dash.openTickets) },
      { ...workerPulse[2], value: String(dash.unreadNotices) },
      { ...workerPulse[3], value: dash.standingText || (me.live ? '—' : standingLabel(worker.standing)) },
    ];
  }, [dash, me.live, meReady]);

  const openRoute = (route: string) => {
    if (
      route === '/(worker)/requests' ||
      route === '/(worker)/chats' ||
      route === '/(worker)/notifications' ||
      route === '/(worker)/tickets' ||
      route === '/(worker)/standing' ||
      route === '/(worker)/complaints'
    ) {
      router.navigate(route as never);
      return;
    }
    router.push(route as never);
  };

  const openQuickAction = (route: string) => {
    if (route === '/(worker)/chats') {
      openRoute(route);
      return;
    }
    pushFromHome(router, route);
  };

  return (
    <Screen scroll tabFriendly>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.push('/(worker)/notifications')}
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
          {me.live && me.title ? <Text style={styles.roleHint}>{me.title}</Text> : null}
        </View>
        <Avatar initials={me.initials} userId={me.profile?.id} uri={me.avatarUrl} onPress={() => router.push('/(worker)/profile')} />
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
            <Text style={styles.locPin}>{!meReady || me.live ? (me.org || 'Your branch') : worker.branchName}</Text>
          </View>
          <Text style={styles.circleSub}>
            {done
              ? `● Day complete · ${a.branchLabel}`
              : checkedIn
                ? `● On site · ${a.branchLabel}`
                : blocked
                  ? '● Outside geofence'
                  : `● Inside geofence · ${a.branchLabel}`}
          </Text>
          <View style={styles.deptPill}>
            <Icon name="user" size={12} color={colors.teal} />
            <Text style={styles.deptPillText}>
              {!meReady || me.live
                ? [me.roleLabel, me.deptName].filter(Boolean).join(' · ') || 'Your role'
                : `${worker.badge} · Your role`}
            </Text>
          </View>
        </View>

        {blocked ? (
          <View style={styles.warnBanner}>
            <Icon name="alert" size={18} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text style={styles.warnTitle}>{`Outside ${a.branchLabel} geofence`}</Text>
              <Text style={styles.warnBody}>
                Move closer to the work location to check in.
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
        pct={attMine.pct}
        present={attMine.present}
        late={attMine.late}
        absent={attMine.absent}
        expected={attMine.expected}
        label={attMine.label ?? 'My attendance · This month'}
        hint={attMine.hint ?? 'working days'}
        onPress={() => openRoute('/(worker)/standing')}
      />

      <View style={styles.pulseHead}>
        <Text style={styles.sectionRow}>My pulse</Text>
        <Text style={styles.pulseHint}>Today · You only</Text>
      </View>
      <View style={styles.pulseRow}>
        {pulse.map((p) => (
          <Pressable
            key={p.id}
            style={[styles.pulseCard, p.id === 'wp4' && styles.pulseTeal]}
            onPress={() => openRoute(p.route)}
          >
            <Text
              style={[
                styles.pulseValue,
                p.tone === 'danger' && { color: colors.danger },
                p.tone === 'warning' && { color: colors.warning },
                p.id === 'wp4' && { color: '#fff', fontSize: 13 },
              ]}
              numberOfLines={2}
            >
              {p.value}
            </Text>
            <Text style={[styles.pulseLabel, p.id === 'wp4' && { color: 'rgba(255,255,255,0.9)' }]}>
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <AttendanceHomeButton href="/(worker)/home/attendance-log" />

      <WorkLogHomeButton href="/(worker)/home/work-log" />

      <Text style={styles.section}>Quick actions</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.qaRow}
      >
        {workerQuickActions.map((q) => (
          <Pressable key={q.id} style={styles.qa} onPress={() => openQuickAction(q.route)}>
            <View style={styles.qaIcon}>
              <Icon name={q.icon} size={18} color={colors.teal} />
            </View>
            <Text style={styles.qaText}>{q.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.scopeBanner}>
        <Icon name="star" size={14} color={colors.warning} />
        <Text style={styles.scopeText}>Own data only · pulse is filtered to you</Text>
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
  roleHint: { fontFamily: font.medium, fontSize: 12, color: colors.muted, marginTop: 2 },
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
  locCaption: { alignItems: 'center', marginTop: 14, gap: 6, width: '100%' },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locPin: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  deptPill: {
    marginTop: 4,
    backgroundColor: colors.soft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  deptPillText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  circleSub: { fontFamily: font.medium, fontSize: 12, color: colors.success },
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
  pulseHint: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  pulseRow: { flexDirection: 'row', gap: 8, marginBottom: layout.cardGap },
  pulseCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 12,
    paddingHorizontal: 4,
    alignItems: 'center',
    minHeight: 72,
    justifyContent: 'center',
  },
  pulseTeal: { backgroundColor: colors.tealDark, borderColor: colors.tealDark },
  pulseValue: { fontFamily: font.bold, fontSize: 18, color: colors.teal, textAlign: 'center' },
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
  scopeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.softGold,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  scopeText: { fontFamily: font.medium, fontSize: 12, color: '#92400E', flex: 1 },
  geoToggle: { paddingVertical: 12, alignItems: 'center' },
  geoToggleText: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
});
