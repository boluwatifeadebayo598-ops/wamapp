import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, ProgressHeader } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { filterCountries } from '../../src/lib/countries';
import { colors, font, radius } from '../../src/theme/tokens';

/** First question: which country is the organisation in (Wamapp is not only for Nigeria). */
export default function Country() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const [query, setQuery] = useState('');
  const list = useMemo(() => filterCountries(query), [query]);

  const choose = (c: string) => update({ country: c, locationCountry: c });

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.head}>
        <ProgressHeader step={1} total={totalSteps} stage="Organization" />
        <Text style={styles.h}>Which country is your organisation in?</Text>
        <Text style={styles.p}>We use this to set up your location. Wamapp works in any country.</Text>
        <View style={styles.search}>
          <Icon name="search" size={16} color={colors.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search for a country"
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            autoCorrect={false}
            accessibilityLabel="Search for a country"
          />
        </View>
      </View>
      <FlatList
        data={list}
        keyExtractor={(c) => c}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={20}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}
        ListEmptyComponent={<Text style={styles.empty}>No country matches “{query}”.</Text>}
        renderItem={({ item }) => {
          const on = data.country === item;
          return (
            <Pressable onPress={() => choose(item)} style={[styles.row, on && styles.rowOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={[styles.rowText, on && styles.rowTextOn]}>{item}</Text>
              {on ? <Icon name="check" size={18} color={colors.teal} /> : null}
            </Pressable>
          );
        }}
      />
      <View style={styles.foot}>
        <Button label="Continue" disabled={!data.country} onPress={() => router.push('/onboarding/company-name')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  head: { paddingHorizontal: 20, paddingTop: 8 },
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    marginVertical: 14,
  },
  searchInput: { flex: 1, paddingVertical: 12, fontFamily: font.regular, fontSize: 15, color: colors.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    marginBottom: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowOn: { borderColor: colors.teal, backgroundColor: colors.soft },
  rowText: { fontFamily: font.medium, fontSize: 16, color: colors.ink },
  rowTextOn: { fontFamily: font.bold, color: colors.teal },
  empty: { fontFamily: font.regular, fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 24 },
  foot: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
});
