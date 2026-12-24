import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from './Icon';
import { pushFromHome } from '../utils/navOrigin';
import { colors, font, radius, shadow, layout } from '../theme/tokens';

/** Home button that opens the daily Attendance log (no extra tab). Same component for every role. */
export function AttendanceHomeButton({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
      onPress={() => pushFromHome(router, href)}
      accessibilityRole="button"
      accessibilityLabel="Attendance"
    >
      <View style={styles.icon}>
        <Icon name="calendar" size={22} color={colors.teal} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Attendance</Text>
        <Text style={styles.sub}>Daily clock-in and clock-out · On time, Late, Absent</Text>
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
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
});
