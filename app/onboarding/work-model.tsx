import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen, SelectCard } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { colors, font } from '../../src/theme/tokens';

const MODELS = [
  { id: 'On-site only', sub: 'Everyone works from locations' },
  { id: 'Remote only', sub: 'Fully distributed team' },
  { id: 'Hybrid', sub: 'Mix of on-site and remote' },
];

export default function WorkModel() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  return (
    <Screen scroll>
      <ProgressHeader step={11} total={totalSteps} stage="Schedule" />
      <Text style={styles.h}>Work model</Text>
      <Text style={styles.p}>How does your team primarily work?</Text>
      <View style={{ gap: 10, marginTop: 20 }}>
        {MODELS.map((m) => (
          <SelectCard key={m.id} title={m.id} subtitle={m.sub} selected={data.workModel === m.id} onPress={() => update({ workModel: m.id })} />
        ))}
      </View>
      <Button style={{ marginTop: 20 }} label="Continue" disabled={!data.workModel} onPress={() => router.push('/onboarding/shifts-yes-no')} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
