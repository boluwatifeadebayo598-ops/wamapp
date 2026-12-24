import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen, TextField, ScreenHeader } from '../../../src/components';
import { getOrgPerson, removePerson } from '../../../src/lib/people';
import { colors, font } from '../../../src/theme/tokens';

export default function RemoveWorker() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();
  const id = String(workerId ?? '');
  const [name, setName] = useState('…');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getOrgPerson(id).then(({ person }) => {
      if (cancelled || !person) return;
      setName(person.name);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const confirm = async () => {
    if (!reason.trim() || busy) return;
    setBusy(true);
    const res = await removePerson({ personId: id, reason: reason.trim() });
    setBusy(false);
    if (!res.ok) {
      Alert.alert('Could not remove', res.error ?? 'Try again.');
      return;
    }
    if (res.usedLive) {
      Alert.alert('Removed', `${name} access ended. History kept.`);
    } else {
      Alert.alert('Demo only', 'Sign in to apply this change in your organisation.');
    }
    router.dismissTo('/(ceo)/people');
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Remove" />
      <Text style={styles.h}>Remove from organisation</Text>
      <Text style={styles.p}>{name} · ends access · keeps history</Text>
      <TextField
        label="Reason"
        value={reason}
        onChangeText={setReason}
        placeholder="Resignation, termination, …"
        multiline
        style={{ minHeight: 90, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <Button
        label={busy ? 'Saving…' : 'Confirm remove'}
        variant="danger"
        disabled={!reason.trim() || busy}
        onPress={confirm}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  p: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 16,
  },
});
