import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen, ScreenHeader, TextField } from '../../../src/components';
import type { TicketItem } from '../../../src/data/mock';
import { applyTicketAction, resolveTicketItem } from '../../../src/lib/tickets';
import { colors, font } from '../../../src/theme/tokens';

export default function ResolveTicket() {
  const { id, action } = useLocalSearchParams<{ id: string; action: 'resolve' | 'uphold' | 'dismiss' }>();
  const router = useRouter();
  const kind = action === 'uphold' ? 'uphold' : action === 'dismiss' ? 'dismiss' : 'resolve';
  const [t, setT] = useState<TicketItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState(
    kind === 'uphold'
      ? 'Concern upheld. Coaching plan and written warning on file.'
      : kind === 'dismiss'
        ? 'Dismissed after review. GPS drift plausible; no further action.'
        : 'Resolved — coaching complete and follow-up scheduled.'
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void resolveTicketItem(String(id)).then(({ ticket }) => {
        if (!active) return;
        setT(ticket);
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
        <ScreenHeader title="Resolve" href="/(hr)/tickets" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!t) {
    return (
      <Screen>
        <ScreenHeader title="Resolve" href="/(hr)/tickets" />
        <Text>Ticket not found</Text>
      </Screen>
    );
  }

  const title =
    kind === 'uphold' ? 'Uphold contest' : kind === 'dismiss' ? 'Dismiss contest' : 'Resolve ticket';

  const submit = async () => {
    setSaving(true);
    try {
      const label =
        kind === 'uphold'
          ? 'HR upheld concern'
          : kind === 'dismiss'
            ? 'HR dismissed contest'
            : 'HR resolved';
      const res = await applyTicketAction(t.id, kind, note.trim() || label);
      if (!res.ok) {
        Alert.alert('Update failed', res.error ?? 'Try again.');
        return;
      }
      Alert.alert(
        kind === 'uphold' ? 'Upheld' : kind === 'dismiss' ? 'Dismissed' : 'Resolved',
        `${t.code ?? t.id} · ${t.workerName}`,
      );
      router.dismissTo(`/(hr)/tickets/${t.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={title} href={`/(hr)/tickets/${t.id}`} />
      <Text style={styles.h}>{title}</Text>
      <Text style={styles.p}>
        {t.title} · {t.workerName}
      </Text>
      <TextField
        label="Resolution note"
        value={note}
        onChangeText={setNote}
        placeholder="Explain the decision…"
        multiline
        style={{ minHeight: 120, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <Button
        label={kind === 'uphold' ? 'Uphold' : kind === 'dismiss' ? 'Dismiss' : 'Resolve'}
        variant={kind === 'dismiss' ? 'secondary' : 'primary'}
        loading={saving}
        onPress={submit}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16 },
});
