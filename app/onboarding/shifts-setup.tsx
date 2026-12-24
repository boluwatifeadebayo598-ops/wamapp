import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen } from '../../src/components';
import { ShiftListEditor } from '../../src/components/ShiftListEditor';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { shiftsProblem } from '../../src/lib/schedule';
import { colors, font } from '../../src/theme/tokens';

export default function ShiftsSetup() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const problem = shiftsProblem(data.shifts);
  return (
    <Screen scroll>
      <ProgressHeader step={13} total={totalSteps} stage="Schedule" />
      <Text style={styles.h}>Your shifts</Text>
      <Text style={styles.p}>
        Add as many shifts as you run. Tap a preset or create your own, rename it and set the start and end. A shift that
        ends earlier than it starts (like Night 22:00 – 06:00) runs overnight. You will put people on shifts after setup.
      </Text>
      <View style={{ marginTop: 18 }}>
        <ShiftListEditor shifts={data.shifts} onChange={(shifts) => update({ shifts })} />
      </View>
      {problem && data.shifts.length > 0 ? <Text style={styles.warn}>{problem}</Text> : null}
      <Button
        style={{ marginTop: 20, marginBottom: 24 }}
        label={`Continue with ${data.shifts.length} shift${data.shifts.length === 1 ? '' : 's'}`}
        disabled={!!problem}
        onPress={() => router.push('/onboarding/grace')}
      />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
  warn: { fontFamily: font.medium, fontSize: 13, color: colors.danger, marginTop: 12 },
});
