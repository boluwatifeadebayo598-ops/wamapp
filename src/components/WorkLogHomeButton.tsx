import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from './Icon';
import { pushFromHome } from '../utils/navOrigin';
import { getMyProfile } from '../lib/session';
import { prefetchWorkLogs } from '../lib/workLog';
import { colors, font, radius, shadow, layout } from '../theme/tokens';

/**
 * Home card for the Work log. Everyone except the CEO opens "My work log" (which links to the team log for managers);
 * the CEO opens the team log directly.
 */
export function WorkLogHomeButton({ href, team }: { href: string; team?: boolean }) {
  const router = useRouter();
  // Warm the cache while Home is on screen, so the work log opens with its entries already there.
  useEffect(() => {
    let live = true;
    void getMyProfile().then((p) => {
      if (live) prefetchWorkLogs(p?.role);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
      onPress={() => pushFromHome(router, href)}
      accessibilityRole="button"
      accessibilityLabel={team ? 'Team work log' : 'Work log'}
    >
      <View style={styles.icon}>
        <Icon name="edit" size={22} color={colors.teal} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{team ? 'Team work log' : 'Work log'}</Text>
        <Text style={styles.sub}>
          {team ? 'What your people worked on, by day' : 'Write what you worked on · see your entries'}
        </Text>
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
