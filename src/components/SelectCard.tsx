import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  title: string;
  subtitle?: string;
  selected?: boolean;
  onPress?: () => void;
};

export function SelectCard({ title, subtitle, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.card, selected && styles.selected]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
    >
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, selected && styles.titleSelected]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.sub, selected && styles.subSelected]}>{subtitle}</Text>
          ) : null}
        </View>
        <View style={[styles.radio, selected && styles.radioOn]}>
          {selected ? <View style={styles.radioDot} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  selected: {
    borderColor: colors.teal,
    backgroundColor: colors.soft,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: {
    fontFamily: font.semibold,
    fontSize: 16,
    color: colors.ink,
    letterSpacing: -0.2,
  },
  titleSelected: { color: colors.tealDark },
  sub: {
    marginTop: 4,
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
  },
  subSelected: { color: colors.teal },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.teal },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.teal,
  },
});
