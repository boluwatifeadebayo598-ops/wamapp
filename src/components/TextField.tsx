import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, radius } from '../theme/tokens';

type Props = TextInputProps & {
  label?: string;
  hint?: string;
  error?: string;
};

export function TextField({ label, hint, error, style, secureTextEntry, ...rest }: Props) {
  const isPassword = Boolean(secureTextEntry);
  const [visible, setVisible] = useState(false);
  // Password / email defaults: never capitalise, autocorrect or spell-check what people type here.
  const noAuto = isPassword
    ? ({ autoCapitalize: 'none', autoCorrect: false, spellCheck: false } as const)
    : rest.keyboardType === 'email-address'
      ? ({ autoCapitalize: 'none', autoCorrect: false, spellCheck: false } as const)
      : null;
  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={isPassword ? styles.row : undefined}>
        <TextInput
          placeholderTextColor={colors.muted}
          {...(noAuto ?? {})}
          secureTextEntry={isPassword && !visible}
          style={[styles.input, isPassword ? styles.inputPw : null, error ? styles.inputError : null, style]}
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
        ) : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!error && hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { justifyContent: 'center' },
  inputPw: { paddingRight: 48 },
  eye: { position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' },
  label: {
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.ink,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontFamily: font.regular,
    fontSize: 16,
    color: colors.ink,
  },
  inputError: { borderColor: colors.danger },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  error: { fontFamily: font.regular, fontSize: 12, color: colors.danger },
});
