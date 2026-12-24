import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { colors, font, radius } from '../theme/tokens';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  textStyle,
}: Props) {
  const v = stylesByVariant[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.base,
        v.btn,
        (disabled || loading) && styles.disabled,
        pressed && !disabled && { opacity: 0.9 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color as string} />
      ) : (
        <Text style={[styles.label, v.text, textStyle]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  label: {
    fontFamily: font.semibold,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  disabled: { opacity: 0.45 },
});

const stylesByVariant: Record<Variant, { btn: ViewStyle; text: TextStyle }> = {
  primary: {
    btn: { backgroundColor: colors.teal },
    text: { color: colors.white },
  },
  secondary: {
    btn: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    text: { color: colors.ink },
  },
  ghost: {
    btn: { backgroundColor: 'transparent' },
    text: { color: colors.teal },
  },
  danger: {
    btn: { backgroundColor: '#FEF2F2' },
    text: { color: colors.danger },
  },
  success: {
    btn: { backgroundColor: colors.success },
    text: { color: colors.white },
  },
};
