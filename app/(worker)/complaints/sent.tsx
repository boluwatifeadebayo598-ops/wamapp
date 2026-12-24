import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { DEV_TOOLS_GUTTER, useDismissTo } from '../../../src/lib/useDismissTo';
import { Button, Screen, ScreenHeader } from '../../../src/components';
import type { ComplaintItem } from '../../../src/data/mock';
import { resolveComplaintItem } from '../../../src/lib/tickets';
import { colors, font } from '../../../src/theme/tokens';

export default function WorkerComplaintSent() {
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
        <ScreenHeader title="Sent" href="/(worker)/complaints" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  return (
    <Screen scroll tabFriendly contentStyle={{ paddingRight: DEV_TOOLS_GUTTER }}>
      <ScreenHeader title="Sent" href="/(worker)/complaints" />
      <Text style={styles.h}>Complaint sent</Text>
      <Text style={styles.p}>
        {c
          ? `“${c.title}” was sent to ${c.directedTo.toUpperCase()}. You’ll see a response here.`
          : 'Your complaint was submitted.'}
      </Text>
      <Button label="Back to complaints" onPress={() => dismissTo('/(worker)/complaints')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, marginBottom: 8 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, lineHeight: 21, marginBottom: 20 },
});
