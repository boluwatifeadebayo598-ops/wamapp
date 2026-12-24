import React from 'react';
import { Pressable, StyleSheet, Text, ViewStyle } from 'react-native';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  glyph: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  size?: number;
  style?: ViewStyle;
  thin?: boolean;
  badge?: boolean;
};

export function IconButton({
  glyph,
  onPress,
  accessibilityLabel,
  size = 40,
  style,
  thin,
  badge,
}: Props) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      style={[
        styles.btn,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: thin ? 0 : 1,
          backgroundColor: thin ? 'transparent' : colors.surface,
        },
        style,
      ]}
    >
      <Text style={[styles.glyph, thin && styles.thinGlyph]}>{glyph}</Text>
      {badge ? <Text style={styles.dot}>●</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.line,
  },
  glyph: { fontSize: 16, color: colors.ink },
  thinGlyph: { fontSize: 20, color: colors.ink, fontWeight: '300' },
  dot: {
    position: 'absolute',
    top: 6,
    right: 8,
    fontSize: 8,
    color: colors.danger,
  },
});
