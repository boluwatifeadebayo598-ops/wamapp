import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen, SelectCard } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { colors, font } from '../../src/theme/tokens';

export default function ShiftsYesNo() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const next = () => {
    if (data.hasShifts) router.push('/onboarding/shifts-setup');
    else router.push('/onboarding/hours');
  };
  return (
    <Screen scroll>
      <ProgressHeader step={12} total={totalSteps} stage="Schedule" />
      <Text style={styles.h}>Do you have shift workers?</Text>
      <Text style={styles.p}>
        Pick how your people are scheduled. Fixed hours means everyone starts and ends at the same time. With shifts you
        create named shifts (Morning, Afternoon, Night…) and put each person on one. You can change this later in
        Profile › Working hours & shifts.
      </Text>
      <View style={{ gap: 10, marginTop: 20 }}>
        <SelectCard
          title="Fixed hours"
          subtitle="Everyone works the same hours, e.g. 08:00 – 17:00"
          selected={data.hasShifts === false}
          onPress={() => update({ hasShifts: false })}
        />
        <SelectCard
          title="Shifts"
          subtitle="Morning, afternoon, evening, night or your own shifts"
          selected={data.hasShifts === true}
          onPress={() => update({ hasShifts: true })}
        />
      </View>
      <Button style={{ marginTop: 20 }} label="Continue" disabled={data.hasShifts === null} onPress={next} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
