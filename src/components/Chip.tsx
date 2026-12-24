import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors, font, radius } from '../theme/tokens';

export type ChipTone =
  | 'neutral'
  | 'teal'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'success'
  | 'warning'
  | 'danger'
  | 'onsite'
  | 'remote'
  | 'review';

type Props = {
  label: string;
  tone?: ChipTone;
  style?: ViewStyle;
};

const toneMap: Record<ChipTone, { bg: string; fg: string }> = {
  neutral: { bg: colors.bg, fg: colors.muted },
  teal: { bg: colors.soft, fg: colors.teal },
  pending: { bg: colors.pendingBg, fg: colors.pendingFg },
  approved: { bg: colors.approvedBg, fg: colors.approvedFg },
  rejected: { bg: colors.rejectedBg, fg: colors.rejectedFg },
  success: { bg: colors.approvedBg, fg: colors.success },
  warning: { bg: colors.pendingBg, fg: colors.warning },
  danger: { bg: colors.rejectedBg, fg: colors.danger },
  onsite: { bg: colors.soft, fg: colors.teal },
  remote: { bg: '#EEF2FF', fg: '#4338CA' },
  review: { bg: '#EEE8FA', fg: '#5B4B8A' },
};

export function Chip({ label, tone = 'neutral', style }: Props) {
  const t = toneMap[tone];
  return (
    <View style={[styles.chip, { backgroundColor: t.bg }, style]}>
      <Text style={[styles.text, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  text: {
    fontFamily: font.medium,
    fontSize: 12,
    letterSpacing: 0.1,
  },
});
