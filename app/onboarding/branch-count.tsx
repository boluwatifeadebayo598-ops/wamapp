import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen, SelectCard } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { colors, font } from '../../src/theme/tokens';

const COUNTS = [2, 3, 4, 5];

export default function BranchCount() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  return (
    <Screen scroll>
      <ProgressHeader step={9} total={totalSteps} stage="Locations" />
      <Text style={styles.h}>How many branches?</Text>
      <Text style={styles.p}>Including headquarters. You can add more later.</Text>
      <View style={{ gap: 10, marginTop: 20 }}>
        {COUNTS.map((n) => (
          <SelectCard key={n} title={`${n} locations`} selected={data.branchCount === n} onPress={() => update({ branchCount: n })} />
        ))}
      </View>
      <Button style={{ marginTop: 20 }} label="Continue" onPress={() => router.push('/onboarding/location-form')} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
