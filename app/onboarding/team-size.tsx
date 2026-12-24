import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen, SelectCard } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { colors, font } from '../../src/theme/tokens';

const SIZES = ['1–10', '11–50', '51–200', '201–500', '500+'];

/** Team size AND one-or-several locations on one screen (they used to be two). */
export default function TeamSize() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const next = () => {
    if (data.locationsMode === 'one') router.push('/onboarding/location-form');
    else router.push('/onboarding/branch-count');
  };
  return (
    <Screen scroll>
      <ProgressHeader step={7} total={totalSteps} stage="Organization" />
      <Text style={styles.h}>How large is your team?</Text>
      <Text style={styles.p}>Approximate headcount across all locations.</Text>
      <View style={{ gap: 10, marginTop: 20 }}>
        {SIZES.map((t) => (
          <SelectCard key={t} title={t + ' people'} selected={data.teamSize === t} onPress={() => update({ teamSize: t })} />
        ))}
      </View>
      <Text style={styles.h2}>Do you operate from one site or several?</Text>
      <View style={{ gap: 10, marginTop: 14 }}>
        <SelectCard title="One location" subtitle="Single HQ or site" selected={data.locationsMode === 'one'} onPress={() => update({ locationsMode: 'one' })} />
        <SelectCard title="Multiple locations" subtitle="HQ plus branches or hubs" selected={data.locationsMode === 'multiple'} onPress={() => update({ locationsMode: 'multiple' })} />
      </View>
      <Button style={{ marginTop: 20 }} label="Continue" disabled={!data.teamSize || !data.locationsMode} onPress={next} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  h2: { fontFamily: font.bold, fontSize: 20, color: colors.ink, letterSpacing: -0.3, marginTop: 28 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
