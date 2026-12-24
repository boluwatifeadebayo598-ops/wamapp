import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, radius } from '../../theme/tokens';

type IonName = React.ComponentProps<typeof Ionicons>['name'];

type Props = TextInputProps & {
  label: string;
  icon: IonName;
  hint?: string;
  /** Inline message under the field (red). */
  error?: string;
  /** Outline the field as invalid without repeating a message (the banner already says it). */
  invalid?: boolean;
};

/**
 * Rounded input with a clear label, a leading icon, a teal focus state and (for passwords) an eye toggle.
 * Email / password defaults: never capitalise, autocorrect or spell-check.
 */
export function AuthField({ label, icon, hint, error, invalid, secureTextEntry, editable = true, style, onFocus, onBlur, ...rest }: Props) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const isPassword = Boolean(secureTextEntry);
  const bad = Boolean(error || invalid);
  const noAuto =
    isPassword || rest.keyboardType === 'email-address'
      ? ({ autoCapitalize: 'none', autoCorrect: false, spellCheck: false } as const)
      : null;
  const iconColor = bad ? colors.danger : focused ? colors.teal : colors.muted;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.box,
          focused && styles.boxFocus,
          bad && styles.boxBad,
          !editable && styles.boxReadonly,
        ]}
      >
        <Ionicons name={icon} size={20} color={iconColor} style={styles.lead} />
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="#9A9C9F"
          selectionColor={colors.teal}
          editable={editable}
          {...(noAuto ?? {})}
          secureTextEntry={isPassword && !visible}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
          {...rest}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setVisible((v) => !v)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Hide password' : 'Show password'}
            style={styles.eye}
          >
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.muted} />
          </Pressable>
        ) : !editable ? (
          <Ionicons name="lock-closed" size={16} color={colors.muted} style={{ marginRight: 14 }} />
        ) : null}
      </View>
      {error ? (
        <View style={styles.msgRow}>
          <Ionicons name="alert-circle" size={14} color={colors.danger} />
          <Text style={[styles.msg, { color: colors.danger }]}>{error}</Text>
        </View>
      ) : hint ? (
        <Text style={[styles.msg, { color: colors.muted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, letterSpacing: 0.1 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  boxFocus: { borderColor: colors.teal, backgroundColor: colors.tealTint },
  boxBad: { borderColor: colors.danger, backgroundColor: '#FFFAFA' },
  boxReadonly: { backgroundColor: '#F1F0EC' },
  lead: { marginLeft: 16, marginRight: 12 },
  input: {
    flex: 1,
    paddingVertical: 14,
    paddingRight: 14,
    fontFamily: font.regular,
    fontSize: 16,
    color: colors.ink,
    // remove the browser focus outline on web previews
    ...({ outlineStyle: 'none' } as object),
  },
  eye: { paddingHorizontal: 16, height: 56, justifyContent: 'center' },
  msgRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  msg: { fontFamily: font.regular, fontSize: 12.5, lineHeight: 17, flexShrink: 1 },
});
