import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WORK_MODES, type WorkMode } from '../lib/workMode';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  value: WorkMode;
  onChange: (m: WorkMode) => void;
  /** Show the one-line explanation of the selected mode under the chips. */
  showHint?: boolean;
};

/** On-site · Remote · Hybrid chooser used everywhere a work mode is picked. */
export function WorkModePicker({ value, onChange, showHint = true }: Props) {
  const current = WORK_MODES.find((m) => m.value === value);
  return (
    <View>
      <View style={styles.chips}>
        {WORK_MODES.map((m) => (
          <Pressable
            key={m.value}
            onPress={() => onChange(m.value)}
            style={[styles.chip, value === m.value && styles.chipOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: value === m.value }}
          >
            <Text style={[styles.chipText, value === m.value && styles.chipTextOn]}>{m.label}</Text>
          </Pressable>
        ))}
      </View>
      {showHint && current ? <Text style={styles.hint}>{current.hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 12, color: colors.ink },
  chipTextOn: { color: '#fff' },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginBottom: 12 },
});
