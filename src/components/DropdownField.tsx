import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { colors, font, radius, shadow } from '../theme/tokens';
import { Icon } from './Icon';

export type DropdownOption = {
  label: string;
  value: string;
};

type Props = {
  label: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  /** Shown while options are loading */
  loading?: boolean;
  disabled?: boolean;
  /** Optional note shown at the top of the open sheet (e.g. empty-state guidance). */
  sheetNote?: string;
  style?: ViewStyle;
};

/**
 * Modal-picker select (real dropdown UX). Not chips.
 */
export function DropdownField({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select…',
  hint,
  loading,
  disabled,
  sheetNote,
  style,
}: Props) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(
    () => options.find((o) => o.value === value),
    [options, value],
  );
  const display = selected?.label ?? (value ? value : '');

  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <Pressable
        onPress={() => {
          if (!disabled && !loading) setOpen(true);
        }}
        disabled={disabled || loading}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.field, (disabled || loading) && styles.fieldDisabled]}
      >
        <Text
          style={[styles.value, !display && styles.placeholder]}
          numberOfLines={1}
        >
          {loading ? 'Loading…' : display || placeholder}
        </Text>
        <Icon name="chevron" size={16} color={colors.muted} style={{ transform: [{ rotate: '90deg' }] }} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>{label}</Text>
            {sheetNote ? <Text style={styles.sheetNote}>{sheetNote}</Text> : null}
            <ScrollView style={styles.sheetScroll} keyboardShouldPersistTaps="handled">
              {options.length === 0 ? (
                <Text style={styles.empty}>No options yet</Text>
              ) : (
                options.map((opt) => {
                  const on = opt.value === value;
                  return (
                    <Pressable
                      key={opt.value}
                      style={[styles.row, on && styles.rowOn]}
                      onPress={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                    >
                      <Text style={[styles.rowText, on && styles.rowTextOn]}>{opt.label}</Text>
                      {on ? <Icon name="check" size={16} color={colors.teal} /> : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontFamily: font.semibold,
    fontSize: 14,
    color: colors.ink,
    marginBottom: 4,
  },
  hint: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginBottom: 8,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow.card,
  },
  fieldDisabled: { opacity: 0.55 },
  value: {
    flex: 1,
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.ink,
  },
  placeholder: { color: colors.muted, fontFamily: font.regular },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,28,30,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
    maxHeight: '70%',
  },
  sheetTitle: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  sheetScroll: { maxHeight: 360 },
  sheetNote: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  empty: {
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
    paddingVertical: 16,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  rowOn: { backgroundColor: colors.soft },
  rowText: { fontFamily: font.medium, fontSize: 15, color: colors.ink, flex: 1, paddingRight: 8 },
  rowTextOn: { fontFamily: font.semibold, color: colors.teal },
});
