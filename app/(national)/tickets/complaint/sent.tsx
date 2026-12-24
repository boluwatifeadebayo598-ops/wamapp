import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { DEV_TOOLS_GUTTER, useDismissTo } from '../../../../src/lib/useDismissTo';
import { Button, Screen, ScreenHeader } from '../../../../src/components';
import type { ComplaintItem } from '../../../../src/data/mock';
import { resolveComplaintItem } from '../../../../src/lib/tickets';
import { colors, font, radius } from '../../../../src/theme/tokens';

export default function ComplaintSent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const dismissTo = useDismissTo(router);
  const [c, setC] = useState<ComplaintItem | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void resolveComplaintItem(String(id)).then(({ complaint }) => {
        if (!active) return;
        setC(complaint);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [id]),
  );

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Sent" href="/(national)/tickets" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  return (
    <Screen tabFriendly contentStyle={{ paddingRight: DEV_TOOLS_GUTTER }}>
      <ScreenHeader title="Sent" href="/(national)/tickets" />
      <View style={styles.card}>
        <Text style={styles.h}>Response sent</Text>
        <Text style={styles.p}>
          {c
            ? `Your reply on “${c.title}” was delivered to ${c.fromName}.`
            : 'Your reply was delivered.'}
        </Text>
      </View>
      <Button label="Back to complaints" onPress={() => dismissTo('/(national)/tickets')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.soft,
    borderRadius: radius.lg,
    padding: 20,
    marginBottom: 20,
    marginTop: 12,
  },
  h: { fontFamily: font.bold, fontSize: 22, color: colors.teal },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.ink, marginTop: 8, lineHeight: 21 },
});
