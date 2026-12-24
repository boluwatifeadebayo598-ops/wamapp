import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, radius } from '../../theme/tokens';
import { Enter } from './Enter';

type Tone = 'error' | 'info' | 'success' | 'warning';

const TONES: Record<Tone, { bg: string; border: string; fg: string; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  error: { bg: colors.softDanger, border: colors.dangerBorder, fg: '#8E1B1B', icon: 'alert-circle' },
  info: { bg: colors.infoBg, border: colors.tealMist, fg: colors.tealDark, icon: 'information-circle' },
  success: { bg: '#E8F6EE', border: colors.successBorder, fg: '#14603D', icon: 'checkmark-circle' },
  warning: { bg: colors.softWarn, border: colors.warnBorder, fg: '#7A4308', icon: 'warning' },
};

type Props = {
  tone?: Tone;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

/** Friendly inline message (replaces bare red text). Slides in softly. */
export function AuthBanner({ tone = 'error', message, actionLabel, onAction }: Props) {
  const t = TONES[tone];
  return (
    <Enter distance={8} duration={260}>
      <View
        accessibilityRole={tone === 'error' ? 'alert' : undefined}
        accessibilityLiveRegion="polite"
        style={[styles.box, { backgroundColor: t.bg, borderColor: t.border }]}
      >
        <Ionicons name={t.icon} size={20} color={t.fg} style={{ marginTop: 1 }} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[styles.text, { color: t.fg }]}>{message}</Text>
          {actionLabel && onAction ? (
            <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button" accessibilityLabel={actionLabel}>
              <Text style={[styles.action, { color: t.fg }]}>{actionLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Enter>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  text: { fontFamily: font.medium, fontSize: 13.5, lineHeight: 19 },
  action: { fontFamily: font.bold, fontSize: 13.5, textDecorationLine: 'underline' },
});
