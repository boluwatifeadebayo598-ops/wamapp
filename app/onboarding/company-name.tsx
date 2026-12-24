import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen, TextField } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { colors, font } from '../../src/theme/tokens';

export default function CompanyName() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  return (
    <Screen scroll>
      <ProgressHeader step={2} total={totalSteps} stage="Organization" />
      <Text style={styles.h}>What is your company called?</Text>
      <Text style={styles.p}>This appears on standing reports and worker invites.</Text>
      <View style={{ gap: 14, marginTop: 20 }}>
        <TextField label="Company name" value={data.companyName} onChangeText={(t) => update({ companyName: t })} placeholder="Your organisation name" />
        <Button label="Continue" disabled={!data.companyName.trim()} onPress={() => router.push('/onboarding/org-type')} />
      </View>
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
