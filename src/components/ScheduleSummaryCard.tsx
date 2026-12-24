import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from './Icon';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { listShifts, loadPolicy, type OrgPolicy, type Shift } from '../lib/companyPolicy';
import { pushFromHome } from '../utils/navOrigin';
import { TAB_KEYS } from '../lib/tabData';
import { colors, font, radius, shadow, layout } from '../theme/tokens';

type Summary = { policy: OrgPolicy; shifts: Shift[]; live: boolean; error?: string };

async function loadSummary(): Promise<Summary> {
  const [p, s] = await Promise.all([loadPolicy(), listShifts()]);
  return { policy: p.policy, shifts: s.rows, live: p.live, error: p.error ?? s.error };
}

/** Home / Team card: shows the current schedule and opens the Working hours & shifts screen (CEO and HR/Admin). */
export function ScheduleSummaryCard({ href, fromHome }: { href: string; fromHome?: boolean }) {
  const router = useRouter();
  const [sum, setSum] = useState<Summary | null>(null);
  useSwrFocus({
    key: TAB_KEYS.schedule,
    load: loadSummary,
    onData: setSum,
    cacheable: (r: Summary) => !r.error,
  });
  const p = sum?.policy;
  let sub = 'Set fixed hours or shifts, grace time and working days';
  if (p && sum?.live) {
    const grace = p.graceMinutes === 0 ? 'no grace' : `${p.graceMinutes} min grace`;
    if (p.scheduleType === 'shifts') {
      const names = sum.shifts.map((s) => s.name).slice(0, 3).join(', ');
      sub = sum.shifts.length === 0 ? 'Shifts · none added yet — tap to add' : `${sum.shifts.length} shift${sum.shifts.length === 1 ? '' : 's'}: ${names}${sum.shifts.length > 3 ? '…' : ''} · ${grace}`;
    } else {
      sub = `Fixed hours ${p.workStart} – ${p.workEnd} · ${grace}`;
    }
  }
  const open = () => (fromHome ? pushFromHome(router, href) : router.push(href as never));
  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]} onPress={open} accessibilityRole="button" accessibilityLabel="Working hours and shifts">
      <View style={styles.icon}>
        <Icon name="clock" size={22} color={colors.teal} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Working hours & shifts</Text>
        <Text style={styles.sub} numberOfLines={2}>{sub}</Text>
      </View>
      <Icon name="chevron" size={20} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: layout.cardGap,
    ...shadow.card,
  },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
});
