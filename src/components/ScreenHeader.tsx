import React, { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, font, shadow } from '../theme/tokens';
import { firstParam } from '../utils/params';
import { Icon } from './Icon';

type Props = {
  title?: string;
  backLabel?: string;
  href?: string;
  /**
   * When search param `from=home` (or `returnTo`) is set, Back goes here
   * (replace) instead of the feature tab root / stack history.
   */
  homeHref?: string;
  /**
   * When true with href: always navigate to href (replace), even if stack
   * history exists. Use for profile-linked entry screens so back returns to
   * Profile instead of Home/tab history.
   */
  replace?: boolean;
  right?: ReactNode;
  onBack?: () => void;
  style?: ViewStyle;
  /** Center title between back + right (gallery style) */
  centered?: boolean;
};

export function ScreenHeader({
  title,
  backLabel,
  href,
  homeHref,
  replace = false,
  right,
  onBack,
  style,
  centered = true,
}: Props) {
  const router = useRouter();
  const params = useLocalSearchParams<{ from?: string; returnTo?: string }>();
  const returnTo = firstParam(params.returnTo);
  const fromHome = firstParam(params.from) === 'home';

  const go = () => {
    if (onBack) {
      onBack();
      return;
    }
    // Origin from Home quick actions wins over tab/stack history.
    if (returnTo) {
      router.replace(returnTo as never);
      return;
    }
    if (fromHome && homeHref) {
      router.replace(homeHref as never);
      return;
    }
    // Explicit replace targets (e.g. Profile → Tickets) beat tab/stack history
    // so hardware/header back does not land on Home.
    if (href && replace) {
      router.replace(href as never);
      return;
    }
    // Prefer stack history for nested screens (Profile → Locations → Edit).
    if (router.canGoBack()) {
      router.back();
      return;
    }
    if (href) {
      // Nothing to go back to (opened cold): replace, so the list is not stacked on top of this screen.
      router.replace(href as never);
    } else if (homeHref) {
      router.replace(homeHref as never);
    }
  };

  return (
    <View style={[styles.row, style]}>
      <Pressable
        onPress={go}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={backLabel || 'Back'}
        style={styles.backBtn}
      >
        <Icon name="back" size={22} color={colors.ink} />
      </Pressable>
      {title ? (
        <Text
          style={[styles.title, centered && styles.titleCentered]}
          numberOfLines={1}
        >
          {title}
        </Text>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <View style={styles.right}>{right ?? <View style={{ width: 40 }} />}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    minHeight: 44,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  title: {
    flex: 1,
    fontFamily: font.bold,
    fontSize: 18,
    color: colors.ink,
    letterSpacing: -0.3,
    marginHorizontal: 10,
  },
  titleCentered: { textAlign: 'center' },
  right: { minWidth: 40, alignItems: 'flex-end' },
});
