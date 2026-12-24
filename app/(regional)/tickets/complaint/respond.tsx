import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen, ScreenHeader, TextField } from '../../../../src/components';
import type { ComplaintItem } from '../../../../src/data/mock';
import { useCachedDetail } from '../../../../src/hooks/useCachedDetail';
import { peekComplaint } from '../../../../src/lib/cachedLookup';
import { resolveComplaintItem, respondComplaintLive } from '../../../../src/lib/tickets';
import { colors, font } from '../../../../src/theme/tokens';

export default function ComplaintRespond() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [response, setResponse] = useState('');

  const { item: c, loading } = useCachedDetail<ComplaintItem>({
    id: String(id),
    label: 'complaint.respond',
    seed: () => peekComplaint(String(id)),
    load: async () => (await resolveComplaintItem(String(id))).complaint,
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Respond" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!c) {
    return (
      <Screen>
        <ScreenHeader title="Respond" />
        <Text>Complaint not found</Text>
      </Screen>
    );
  }

  const send = () => {
    if (!response.trim() || saving) return;
    void (async () => {
      setSaving(true);
      try {
        const res = await respondComplaintLive(c.id, response.trim());
        if (!res.ok) {
          Alert.alert('Could not send', res.error ?? 'Try again.');
          return;
        }
        router.replace({ pathname: '/(regional)/tickets/complaint/sent', params: { id: c.id } });
      } finally {
        setSaving(false);
      }
    })();
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Respond" href={`/(regional)/tickets/complaint/${c.id}`} />
      <Text style={styles.p}>
        {c.title} · {c.fromName}
      </Text>
      <TextField
        label="Your response"
        value={response}
        onChangeText={setResponse}
        placeholder="Acknowledge and outline next steps…"
        multiline
        style={{ minHeight: 140, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <Button label="Send response" disabled={!response.trim()} loading={saving} onPress={send} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 16 },
});
