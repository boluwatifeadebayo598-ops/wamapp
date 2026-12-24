import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { reportError } from '../lib/errorReporting';
import { colors, font, radius } from '../theme/tokens';

/** Shown instead of a white screen when a screen crashes. The error is reported (SQL 082) and the person can try again. */
export function AppErrorFallback({ error, retry }: { error: Error; retry: () => void }) {
  useEffect(() => {
    reportError(error, 'screen-crash');
  }, [error]);
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card} accessibilityRole="alert">
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.body}>
          This screen hit a problem. It has been reported. Try again, or go back and open it a second time.
        </Text>
        <Pressable onPress={retry} style={styles.btn} accessibilityRole="button" accessibilityLabel="Try again">
          <Text style={styles.btnText}>Try again</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24 },
  card: { gap: 12, alignItems: 'center' },
  title: { fontFamily: font.bold, fontSize: 20, color: colors.ink },
  body: { fontFamily: font.regular, fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 20 },
  btn: { backgroundColor: colors.teal, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 28, marginTop: 8 },
  btnText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
});
