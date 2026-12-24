import React, { useRef } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, radius } from '../../theme/tokens';

type IonName = React.ComponentProps<typeof Ionicons>['name'];
type Variant = 'primary' | 'secondary' | 'outline' | 'ghost';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  icon?: IonName;
  trailingIcon?: IonName;
  style?: ViewStyle;
};

/** Primary call-to-action: 56px, rounded, springs down on press, spinner while loading. */
export function AuthButton({ label, onPress, variant = 'primary', loading, disabled, icon, trailingIcon, style }: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) =>
    Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 4 }).start();
  const off = Boolean(disabled || loading);
  const fg = variant === 'primary' ? colors.white : variant === 'secondary' ? colors.tealDark : variant === 'outline' ? colors.ink : colors.teal;

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off, busy: Boolean(loading) }}
        onPress={onPress}
        disabled={off}
        onPressIn={() => to(0.97)}
        onPressOut={() => to(1)}
        style={({ pressed }) => [
          styles.base,
          variantStyle[variant],
          variant === 'primary' && !off && styles.primaryShadow,
          disabled && !loading && styles.disabled,
          pressed && { opacity: 0.92 },
        ]}
      >
        {loading ? (
          <View style={styles.row}>
            <ActivityIndicator color={fg} />
          </View>
        ) : (
          <View style={styles.row}>
            {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
            <Text style={[styles.label, { color: fg }]}>{label}</Text>
            {trailingIcon ? <Ionicons name={trailingIcon} size={20} color={fg} /> : null}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontFamily: font.semibold, fontSize: 16, letterSpacing: -0.1 },
  disabled: { opacity: 0.45 },
  primaryShadow: {
    shadowColor: colors.tealDark,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 5,
  },
});

const variantStyle: Record<Variant, ViewStyle> = {
  primary: { backgroundColor: colors.teal },
  secondary: { backgroundColor: colors.tealMist },
  outline: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line },
  ghost: { backgroundColor: 'transparent', minHeight: 44 },
};
