import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { DEFAULT_GRACE, GRACE_CHOICES, parseGrace } from '../../src/lib/schedule';
import { colors, font, radius } from '../../src/theme/tokens';
import { EARLY_CHECKIN_OPTIONS } from '../../src/lib/checkInRules';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Grace() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const parsed = parseGrace(data.graceMinutes);
  const preset = parsed != null && (GRACE_CHOICES as readonly number[]).includes(parsed) ? parsed : null;
  const toggleDay = (d: string) => {
    const set = new Set(data.workingDays);
    if (set.has(d)) set.delete(d);
    else set.add(d);
    update({ workingDays: DAYS.filter((x) => set.has(x)) });
  };
  const startLabel = data.hasShifts ? 'a shift starts' : `the working day starts (${data.workStart})`;
  return (
    <Screen scroll>
      <ProgressHeader step={14} total={totalSteps} stage="Schedule" />
      <Text style={styles.h}>Grace time and working days</Text>
      <Text style={styles.p}>
        How many minutes after {startLabel} can someone check in before they are marked Late? The default is {DEFAULT_GRACE} minutes.
      </Text>
      <View style={styles.chips}>
        {GRACE_CHOICES.map((g) => (
          <Pressable key={g} onPress={() => update({ graceMinutes: String(g) })} style={[styles.chip, preset === g && styles.chipOn]} accessibilityRole="button">
            <Text style={[styles.chipText, preset === g && styles.chipTextOn]}>{g === 0 ? 'None' : `${g} min`}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Or type any number of minutes</Text>
      <TextInput
        style={[styles.input, parsed == null && styles.inputBad]}
        value={data.graceMinutes}
        onChangeText={(t) => update({ graceMinutes: t.replace(/[^\d]/g, '').slice(0, 3) })}
        keyboardType="number-pad"
        placeholder={String(DEFAULT_GRACE)}
        placeholderTextColor={colors.muted}
        accessibilityLabel="Grace time in minutes"
      />
      {parsed == null ? (
        <Text style={styles.warn}>Enter a number from 0 to 240.</Text>
      ) : (
        <Text style={styles.note}>
          {parsed === 0
            ? 'Anyone who checks in after the start time is Late.'
            : `A check-in up to ${parsed} min after the start is on time. After that it is marked Late automatically.`}
        </Text>
      )}
      {!data.hasShifts ? (
        <>
          <Text style={styles.label}>How early can staff check in before start time?</Text>
          <View style={styles.chips}>
            {EARLY_CHECKIN_OPTIONS.map((o) => {
              const on = (data.earlyCheckinMinutes ?? null) === o.value;
              return (
                <Pressable key={o.label} onPress={() => update({ earlyCheckinMinutes: o.value })} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      <Text style={styles.label}>Working days</Text>
      <Text style={styles.p}>Select the days your organisation normally operates. Check-ins on other days are never marked Late or Absent.</Text>
      <View style={styles.chips}>
        {DAYS.map((d) => {
          const on = data.workingDays.includes(d);
          return (
            <Pressable key={d} onPress={() => toggleDay(d)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{d}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button style={{ marginTop: 24 }} label="Continue" disabled={parsed == null || data.workingDays.length === 0} onPress={() => router.push('/onboarding/review')} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 20 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  chipTextOn: { color: '#fff' },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, marginTop: 22, marginBottom: 8 },
  input: {
    height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface,
    paddingHorizontal: 16, fontFamily: font.semibold, fontSize: 18, color: colors.ink,
  },
  inputBad: { borderColor: colors.danger },
  note: { fontFamily: font.regular, fontSize: 13, color: colors.teal, marginTop: 10, lineHeight: 18 },
  warn: { fontFamily: font.medium, fontSize: 13, color: colors.danger, marginTop: 10 },
});
