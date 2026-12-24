import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, font, radius } from '../theme/tokens';
import { isTime, padTime, stepTime, typeTime } from '../lib/schedule';

type Props = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Minutes moved by the − / + buttons. */
  step?: number;
};

/** HH:MM field: type digits ("0930" -> 09:30) or nudge with − / +. */
export function TimeField({ label, value, onChange, step = 30 }: Props) {
  const bad = value.length > 0 && !isTime(value);
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.row, bad && styles.rowBad]}>
        <Pressable style={styles.step} onPress={() => onChange(stepTime(value, -step))} hitSlop={6} accessibilityLabel={`${label} earlier`}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={(t) => onChange(typeTime(t))}
          onBlur={() => {
            if (isTime(value)) onChange(padTime(value));
          }}
          keyboardType="number-pad"
          placeholder="HH:MM"
          placeholderTextColor={colors.muted}
          maxLength={5}
          accessibilityLabel={label}
        />
        <Pressable style={styles.step} onPress={() => onChange(stepTime(value, step))} hitSlop={6} accessibilityLabel={`${label} later`}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: font.semibold, fontSize: 12, color: colors.muted, marginBottom: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 6,
    height: 48,
  },
  rowBad: { borderColor: colors.danger },
  step: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: font.bold, fontSize: 18, color: colors.teal, marginTop: -2 },
  input: { flex: 1, textAlign: 'center', fontFamily: font.semibold, fontSize: 16, color: colors.ink },
});
