import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { LEGAL_UPDATED, type LegalSection } from '../data/legal';
import { colors, font } from '../theme/tokens';

/** Shared shell for the Privacy Policy and Terms screens (reachable signed out, from login and Profile). */
export function LegalScreen({ title, sections }: { title: string; sections: LegalSection[] }) {
  const router = useRouter();
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/login');
  };
  return (
    <Screen scroll>
      <ScreenHeader title={title} onBack={back} />
      <Text style={styles.updated}>Last updated {LEGAL_UPDATED}</Text>
      {sections.map((s) => (
        <View key={s.heading} style={{ marginBottom: 18 }}>
          <Text style={styles.h}>{s.heading}</Text>
          {s.body.map((p, i) => (
            <Text key={i} style={styles.p}>
              {p}
            </Text>
          ))}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  updated: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginBottom: 16 },
  h: { fontFamily: font.bold, fontSize: 16, color: colors.ink, marginBottom: 6 },
  p: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.ink, marginBottom: 8 },
});
