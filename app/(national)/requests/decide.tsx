import React, { useEffect } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, ScreenHeader } from '../../../src/components';
import { colors } from '../../../src/theme/tokens';

/** CEO cannot approve — HR owns decisions. Keep route so old links don't crash. */
export default function RequestDecide() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  useEffect(() => {
    const t = setTimeout(() => {
      router.dismissTo(id ? `/(national)/requests/${id}` : '/(national)/requests');
    }, 50);
    return () => clearTimeout(t);
  }, [id, router]);

  return (
    <Screen>
      <ScreenHeader title="Request" href="/(national)/requests" />
      <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      <Text style={{ textAlign: 'center', marginTop: 12, color: colors.muted }}>
        Only HR/Admin and the CEO can approve or reject. Opening request…
      </Text>
    </Screen>
  );
}
