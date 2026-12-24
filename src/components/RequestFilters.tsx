import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { colors, font, radius, shadow } from '../theme/tokens';
import { orgToday } from '../lib/orgTime';

/**
 * Request lists are filtered by exactly two things: status (the Pending / Approved / Rejected tabs) and period.
 * There is NO request-type filter: a type is free text the worker writes (Leave, Wedding, Medical, ...).
 */
export const PERIODS = [
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_year', label: 'This year' },
  { value: 'all', label: 'All time' },
] as const;

export type PeriodValue = (typeof PERIODS)[number]['value'];

function parseSubmitted(submittedAt: string): Date | null {
  const m = submittedAt.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function inPeriod(submittedAt: string, period: PeriodValue, now?: Date): boolean {
  if (period === 'all') return true;
  const d = parseSubmitted(submittedAt);
  if (!d) return true;
  // submittedAt is written in company time (SQL 063), so "this month" is the company's month too
  const [cy, cm] = orgToday().split('-').map(Number);
  const y = now ? now.getFullYear() : cy;
  const m = now ? now.getMonth() : cm - 1;
  if (period === 'this_month') return d.getFullYear() === y && d.getMonth() === m;
  if (period === 'last_month') {
    const last = new Date(y, m - 1, 1);
    return d.getFullYear() === last.getFullYear() && d.getMonth() === last.getMonth();
  }
  return d.getFullYear() === y; // this_year
}

export function PeriodDropdown({ value, onChange }: { value: PeriodValue; onChange: (v: PeriodValue) => void }) {
  const [open, setOpen] = useState(false);
  const meta = PERIODS.find((p) => p.value === value) ?? PERIODS[0];
  return (
    <>
      <Pressable style={styles.dropdown} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Time range">
        <View style={styles.dropdownLeft}>
          <Icon name="clock" size={16} color={colors.teal} />
          <Text style={styles.dropdownLabel}>{meta.label}</Text>
        </View>
        <Icon name="chevron" size={16} color={colors.muted} style={{ transform: [{ rotate: '90deg' }] }} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Time range</Text>
            {PERIODS.map((p) => {
              const on = value === p.value;
              return (
                <Pressable
                  key={p.value}
                  style={[styles.row, on && styles.rowOn]}
                  onPress={() => {
                    onChange(p.value);
                    setOpen(false);
                  }}
                >
                  <Text style={[styles.rowText, on && styles.rowTextOn]}>{p.label}</Text>
                  {on ? <Icon name="check" size={18} color={colors.teal} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    ...shadow.card,
  },
  dropdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dropdownLabel: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  backdrop: { flex: 1, backgroundColor: 'rgba(26,28,30,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 4,
  },
  sheetTitle: { fontFamily: font.bold, fontSize: 16, color: colors.ink, marginBottom: 8, letterSpacing: -0.2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  rowOn: { backgroundColor: colors.soft },
  rowText: { fontFamily: font.medium, fontSize: 15, color: colors.ink },
  rowTextOn: { fontFamily: font.semibold, color: colors.teal },
});
