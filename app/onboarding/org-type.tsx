import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen, SelectCard, TextField } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { ORG_TYPE_CHOICES, needsIndustryQuestion } from '../../src/lib/orgTerms';
import { colors, font } from '../../src/theme/tokens';

export default function OrgType() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const needOther = data.orgType === 'Other';
  const typeText = needOther ? data.orgTypeOther || data.orgType : data.orgType;
  const can = data.orgType && (!needOther || data.orgTypeOther.trim());
  // A different type means different leader titles: the role picked on the next screen must be chosen again.
  const choose = (value: string) => update(data.orgType === value ? { orgType: value } : { orgType: value, founderRole: '' });
  return (
    <Screen scroll>
      <ProgressHeader step={3} total={totalSteps} stage="Organization" />
      <Text style={styles.h}>What kind of organisation?</Text>
      <Text style={styles.p}>
        This sets the job titles people see (for example Senior Pastor in a church, Principal in a school). You can change any title later.
      </Text>
      <View style={{ gap: 10, marginTop: 20 }}>
        {ORG_TYPE_CHOICES.map((t) => (
          <SelectCard key={t.value} title={t.value} subtitle={t.hint} selected={data.orgType === t.value} onPress={() => choose(t.value)} />
        ))}
        {needOther ? (
          <TextField label="Please specify" value={data.orgTypeOther} onChangeText={(t) => update({ orgTypeOther: t })} placeholder="e.g. Cooperative" />
        ) : null}
      </View>
      <Button style={{ marginTop: 20 }} label="Continue" disabled={!can} onPress={() => router.push((needsIndustryQuestion(typeText) ? '/onboarding/industry' : '/onboarding/founder-role') as never)} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
