import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen, SelectCard } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { colors, font, radius } from '../../src/theme/tokens';

const INDUSTRIES = [
  'Logistics & transport',
  'Retail & commerce',
  'Healthcare',
  'Financial services',
  'Technology',
  'Manufacturing',
  'Education',
  'Hospitality',
  'Agriculture',
  'Construction',
  'Government / public sector',
  'Nonprofit',
  'Other',
];

export default function Industry() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return INDUSTRIES;
    return INDUSTRIES.filter((t) => t.toLowerCase().includes(q));
  }, [query]);

  return (
    <Screen scroll>
      <ProgressHeader step={4} total={totalSteps} stage="Organization" />
      <Text style={styles.h}>Industry</Text>
      <Text style={styles.p}>We tune check-in defaults and standing metrics.</Text>
      <TextInput
        style={styles.search}
        placeholder="Search industries…"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      <View style={{ gap: 10, marginTop: 14 }}>
        {filtered.map((t) => (
          <SelectCard
            key={t}
            title={t}
            selected={data.industry === t}
            onPress={() => update({ industry: t })}
          />
        ))}
        {filtered.length === 0 ? (
          <Text style={styles.empty}>No industries match “{query.trim()}”.</Text>
        ) : null}
      </View>
      <Button
        style={{ marginTop: 20 }}
        label="Continue"
        disabled={!data.industry}
        onPress={() => router.push('/onboarding/founder-role')}
      />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
  search: {
    marginTop: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: font.regular,
    fontSize: 15,
    color: colors.ink,
  },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 8 },
});
