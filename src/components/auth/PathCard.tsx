import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, radius } from '../../theme/tokens';

type IonName = React.ComponentProps<typeof Ionicons>['name'];

type Props = {
  title: string;
  body: string;
  icon: IonName;
  onPress: () => void;
  /** Prominent card (teal, gold accent). Others are calm white cards. */
  primary?: boolean;
  badge?: string;
  disabled?: boolean;
};

/** One of the three entry paths: icon tile, title, one-line description, chevron. */
export function PathCard({ title, body, icon, onPress, primary, badge, disabled }: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) =>
    Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 4 }).start();

  return (
    <Animated.View style={{ transform: [{ scale }], opacity: disabled ? 0.5 : 1 }}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        onPressIn={() => to(0.975)}
        onPressOut={() => to(1)}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={body}
        style={[styles.card, primary ? styles.cardPrimary : styles.cardSecondary]}
      >
        {primary ? (
          <>
            <View style={styles.deco1} pointerEvents="none" />
            <View style={styles.deco2} pointerEvents="none" />
          </>
        ) : null}
        <View style={[styles.iconTile, primary ? styles.iconTilePrimary : styles.iconTileSecondary]}>
          <Ionicons name={icon} size={primary ? 26 : 22} color={primary ? colors.white : colors.teal} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
          <Text style={[styles.title, primary && { color: colors.white, fontSize: 17 }]}>{title}</Text>
          <Text style={[styles.body, primary && { color: 'rgba(255,255,255,0.82)' }]}>{body}</Text>
        </View>
        <View style={[styles.chev, primary ? styles.chevPrimary : styles.chevSecondary]}>
          <Ionicons name="arrow-forward" size={16} color={primary ? colors.tealDark : colors.muted} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 22,
    overflow: 'hidden',
  },
  cardPrimary: {
    backgroundColor: colors.teal,
    paddingVertical: 20,
    paddingHorizontal: 18,
    shadowColor: colors.tealDark,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 7,
  },
  cardSecondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 15,
    paddingHorizontal: 16,
    shadowColor: '#1A1C1E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  deco1: {
    position: 'absolute',
    right: -34,
    top: -44,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  deco2: {
    position: 'absolute',
    right: 46,
    bottom: -30,
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(196,163,90,0.22)',
  },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  iconTilePrimary: { width: 54, height: 54, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.16)' },
  iconTileSecondary: { width: 46, height: 46, borderRadius: 15, backgroundColor: colors.soft },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.gold,
    borderRadius: radius.full,
    paddingHorizontal: 9,
    paddingVertical: 2,
    marginBottom: 4,
  },
  badgeText: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 0.6, color: colors.tealDark, textTransform: 'uppercase' },
  title: { fontFamily: font.semibold, fontSize: 16, color: colors.ink, letterSpacing: -0.2 },
  body: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.muted },
  chev: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  chevPrimary: { backgroundColor: colors.gold },
  chevSecondary: { backgroundColor: '#F3F2EE' },
});
