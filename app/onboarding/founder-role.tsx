import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { sessionHasChosenPassword } from '../../src/lib/onboarding';
import { nextOnboardingRoute } from '../../src/lib/authRouting';
import { Button, ProgressHeader, Screen, SelectCard } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { FOUNDER_CHOICES, kindOfOrgType } from '../../src/lib/orgTerms';
import { colors, font } from '../../src/theme/tokens';

export default function FounderRole() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const typeText = data.orgType === 'Other' ? data.orgTypeOther || data.orgType : data.orgType;
  const roles = FOUNDER_CHOICES[kindOfOrgType(typeText)];
  // Next: create the account (email + password); someone already signed in skips straight to the next question.
  const goNext = async () => {
    const chosen = await sessionHasChosenPassword();
    if (chosen === null) router.push('/onboarding/create-account');
    else if (chosen === false) router.replace('/onboarding/create-password?mode=session');
    else router.push(nextOnboardingRoute({ ...data }) as never);
  };
  return (
    <Screen scroll>
      <ProgressHeader step={5} total={totalSteps} stage="Organization" />
      <Text style={styles.h}>Who is setting this up?</Text>
      <Text style={styles.p}>
        The leader or an admin can set up the organisation. An admin does not get the leader’s powers: the leader joins later when the admin invites them.
      </Text>
      <View style={{ gap: 10, marginTop: 20 }}>
        {roles.map((r) => (
          <SelectCard key={r.id} title={r.id} subtitle={r.sub} selected={data.founderRole === r.id} onPress={() => update({ founderRole: r.id })} />
        ))}
      </View>
      <Button style={{ marginTop: 20 }} label="Continue" disabled={!data.founderRole} onPress={() => void goNext()} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
