import React from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LEGAL_CONTACT } from '../data/legal';
import { colors, font } from '../theme/tokens';

const contactSupport = () => {
  Linking.openURL(`mailto:${LEGAL_CONTACT}?subject=Wamapp%20support`).catch(() =>
    Alert.alert('Support', `No email app is set up on this phone. Write to ${LEGAL_CONTACT}.`),
  );
};

/** "Terms of Use · Privacy Policy · Support" links (store reviewers look for these on login and in settings). */
export function LegalLinks({ prefix }: { prefix?: string }) {
  const router = useRouter();
  return (
    <View style={styles.wrap}>
      {prefix ? <Text style={styles.txt}>{prefix} </Text> : null}
      <Text style={styles.link} accessibilityRole="link" onPress={() => router.push('/terms' as never)}>
        Terms of Use
      </Text>
      <Text style={styles.txt}> · </Text>
      <Text style={styles.link} accessibilityRole="link" onPress={() => router.push('/privacy' as never)}>
        Privacy Policy
      </Text>
      {prefix ? null : (
        <>
          <Text style={styles.txt}> · </Text>
          <Text style={styles.link} accessibilityRole="link" onPress={contactSupport}>
            Support
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 14, marginBottom: 8 },
  txt: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  link: { fontFamily: font.semibold, fontSize: 12, color: colors.teal, textDecorationLine: 'underline' },
});
