import React from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, font, radius, shadow } from '../theme/tokens';
import { Icon } from './Icon';
import { TimeField } from './TimeField';
import {
  type DraftShift,
  SHIFT_PRESETS,
  durationLabel,
  isOvernight,
  shiftProblem,
} from '../lib/schedule';

type Props = {
  shifts: DraftShift[];
  onChange: (next: DraftShift[]) => void;
  /** Shown on each shift when known (shift name lower-case -> people). */
  people?: Record<string, number>;
  /** Show the per-shift grace override (the manager screen does; onboarding keeps one company grace). */
  showGrace?: boolean;
  companyGrace?: number;
  /** Called before a shift that already exists on the server is removed (so the screen can warn about people on it). */
  onRemove?: (index: number, shift: DraftShift) => void;
};

/**
 * Any number of named shifts: pick a preset (Morning / Afternoon / Evening / Night) or add a custom one, rename it,
 * change start / end, delete it. An end earlier than the start means the shift runs overnight.
 */
export function ShiftListEditor({ shifts, onChange, people, showGrace, companyGrace, onRemove }: Props) {
  const used = new Set(shifts.map((s) => s.name.trim().toLowerCase()));
  const patch = (i: number, p: Partial<DraftShift>) => onChange(shifts.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const remove = (i: number) => {
    if (onRemove) return onRemove(i, shifts[i]);
    onChange(shifts.filter((_, j) => j !== i));
  };
  const addCustom = () => {
    let n = shifts.length + 1;
    while (used.has(`shift ${n}`)) n += 1;
    onChange([...shifts, { name: `Shift ${n}`, start: '09:00', end: '17:00' }]);
  };

  return (
    <View style={{ gap: 12 }}>
      {shifts.map((s, i) => {
        const problem = shiftProblem(s, shifts);
        const night = isOvernight(s.start, s.end);
        const dur = durationLabel(s.start, s.end);
        const count = people?.[s.name.trim().toLowerCase()];
        return (
          <View key={i} style={[styles.card, problem ? styles.cardBad : null]}>
            <View style={styles.head}>
              <TextInput
                style={styles.name}
                value={s.name}
                onChangeText={(t) => patch(i, { name: t.slice(0, 40) })}
                placeholder="Shift name"
                placeholderTextColor={colors.muted}
                accessibilityLabel="Shift name"
              />
              <Pressable
                onPress={() => remove(i)}
                hitSlop={8}
                style={styles.trash}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${s.name || 'shift'}`}
              >
                <Icon name="close" size={16} color={colors.danger} />
              </Pressable>
            </View>
            <View style={styles.times}>
              <TimeField label="Starts" value={s.start} onChange={(v) => patch(i, { start: v })} />
              <TimeField label="Ends" value={s.end} onChange={(v) => patch(i, { end: v })} />
            </View>
            <View style={styles.meta}>
              {dur ? <Text style={styles.metaText}>{dur}</Text> : null}
              {night ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>Overnight · ends next day</Text>
                </View>
              ) : null}
              {typeof count === 'number' ? <Text style={styles.metaText}>{count} {count === 1 ? 'person' : 'people'}</Text> : null}
            </View>
            {showGrace ? (
              <View style={styles.graceRow}>
                <Text style={styles.graceLabel}>Grace for this shift (min)</Text>
                <TextInput
                  style={styles.graceInput}
                  value={s.grace ?? ''}
                  onChangeText={(t) => patch(i, { grace: t.replace(/[^\d]/g, '').slice(0, 3) })}
                  keyboardType="number-pad"
                  placeholder={companyGrace != null ? `${companyGrace} (company)` : 'company'}
                  placeholderTextColor={colors.muted}
                />
              </View>
            ) : null}
            {problem ? <Text style={styles.problem}>{problem}</Text> : null}
          </View>
        );
      })}

      <Text style={styles.addTitle}>Add a shift</Text>
      <View style={styles.presets}>
        {SHIFT_PRESETS.filter((p) => !used.has(p.name.toLowerCase())).map((p) => (
          <Pressable
            key={p.name}
            style={styles.preset}
            onPress={() => onChange([...shifts, { name: p.name, start: p.start, end: p.end }])}
            accessibilityRole="button"
            accessibilityLabel={`Add ${p.name} shift`}
          >
            <Text style={styles.presetName}>{p.name}</Text>
            <Text style={styles.presetHint}>{p.hint}</Text>
          </Pressable>
        ))}
        <Pressable style={[styles.preset, styles.presetCustom]} onPress={addCustom} accessibilityRole="button" accessibilityLabel="Add custom shift">
          <Text style={[styles.presetName, { color: colors.teal }]}>+ Custom shift</Text>
          <Text style={styles.presetHint}>Any name and times</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function confirmRemoveShift(name: string, people: number, onConfirm: () => void) {
  Alert.alert(
    `Delete “${name || 'this shift'}”?`,
    people > 0
      ? `${people} ${people === 1 ? 'person is' : 'people are'} on this shift. They go back to the company working hours.`
      : 'Nobody is on this shift.',
    [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onConfirm },
    ],
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10, ...shadow.card },
  cardBad: { borderColor: colors.danger },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontFamily: font.bold, fontSize: 17, color: colors.ink, paddingVertical: 4 },
  trash: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FDECEC', alignItems: 'center', justifyContent: 'center' },
  times: { flexDirection: 'row', gap: 10 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  metaText: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  badge: { backgroundColor: '#EEE8FA', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontFamily: font.semibold, fontSize: 11, color: '#5B3FB0' },
  problem: { fontFamily: font.medium, fontSize: 12, color: colors.danger },
  graceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  graceLabel: { fontFamily: font.medium, fontSize: 12, color: colors.muted, flex: 1 },
  graceInput: {
    width: 120, height: 38, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, textAlign: 'center',
    fontFamily: font.semibold, fontSize: 14, color: colors.ink, backgroundColor: colors.surface,
  },
  addTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, marginTop: 4 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { backgroundColor: colors.soft, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10, minWidth: 140 },
  presetCustom: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.teal, borderStyle: 'dashed' },
  presetName: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  presetHint: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
});
