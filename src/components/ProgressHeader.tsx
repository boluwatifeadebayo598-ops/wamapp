import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius } from '../theme/tokens';
import { Icon } from './Icon';
import { useOnboardingNav } from './useOnboardingNav';

type Props = {
  step: number;
  total: number;
  stage?: string;
  onBack?: () => void;
  hideBack?: boolean;
};

export function ProgressHeader({ step, total, stage, onBack, hideBack }: Props) {
  const nav = useOnboardingNav();
  const pct = Math.max(0, Math.min(1, step / total));
  // Every sign-up screen has a Back that goes to the previous QUESTION (even when the phone has no screen history).
  const showBack = !hideBack;
  const back = onBack ?? nav.goBack;

  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        {showBack ? (
          <Pressable
            onPress={back}
            hitSlop={12}
            style={styles.back}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Icon name="back" size={22} color={colors.teal} />
          </Pressable>
        ) : (
          <View style={{ width: 36 }} />
        )}
        {stage ? <Text style={styles.stage}>{stage}</Text> : <View />}
        <Text style={styles.count}>
          {step}/{total}
        </Text>
      </View>
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${pct * 100}%` }]} />
      </View>
      {step > 1 ? (
        <Pressable onPress={nav.startOver} hitSlop={8} style={styles.restart} accessibilityRole="button" accessibilityLabel="Start over from the beginning">
          <Text style={styles.restartText}>Start over</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  restart: { alignSelf: 'flex-end', marginTop: -2 },
  restartText: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  wrap: { gap: 10, marginBottom: 8 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.soft,
  },
  stage: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  count: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.muted,
    minWidth: 40,
    textAlign: 'right',
  },
  bar: {
    height: 6,
    backgroundColor: colors.line,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: colors.teal,
    borderRadius: radius.full,
  },
});
