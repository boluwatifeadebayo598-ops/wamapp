import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen, ScreenHeader, TextField } from './index';
import { type RequestItem } from '../data/mock';
import { useCachedDetail } from '../hooks/useCachedDetail';
import { peekRequest } from '../lib/cachedLookup';
import { applyRequestDecisionToCaches, decideRequestLive, resolveRequest } from '../lib/requests';
import { colors, font, radius } from '../theme/tokens';

/**
 * Approve / reject sheet for HR/Admin AND the CEO (same screen, same rules: nobody decides their own request).
 * Optimistic: on success the cached lists already show the new status before the detail screen reloads.
 */
export function RequestDecideScreen({ base }: { base: string }) {
  const { id, action } = useLocalSearchParams<{ id: string; action: 'approved' | 'rejected' }>();
  const router = useRouter();
  const rid = String(id);
  const isApprove = action === 'approved';
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');

  const { item: r, loading } = useCachedDetail<RequestItem>({
    id: rid,
    label: 'request.decide',
    seed: () => peekRequest(rid),
    load: async () => (await resolveRequest(rid)).request,
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Request" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!r) {
    return (
      <Screen>
        <ScreenHeader title="Request" />
        <Text>Request not found</Text>
      </Screen>
    );
  }

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const status = isApprove ? 'approved' : 'rejected';
      const res = await decideRequestLive(r.id, status, note.trim() || undefined, {
        workerId: r.workerId,
        type: r.type,
      });
      if (!res.ok) {
        Alert.alert('Update failed', res.error ?? 'Try again.');
        return;
      }
      applyRequestDecisionToCaches(r.id, status, note);
      Alert.alert(isApprove ? 'Approved' : 'Rejected', `${r.type} for ${r.workerName}`);
      router.dismissTo(`${base}/${r.id}` as never);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Request" href={`${base}/${r.id}`} />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.h}>{isApprove ? `Approve ${r.type.toLowerCase()}` : `Reject ${r.type.toLowerCase()}`}</Text>
        <Text style={styles.p}>
          {r.workerName} · {r.type === 'Leave' ? 'Annual' : r.type} · {r.dates ?? r.submittedAt}
        </Text>
        <TextField
          label={`Response to ${r.workerName.split(' ')[0]} (${isApprove ? 'optional' : 'recommended'})`}
          value={note}
          onChangeText={setNote}
          placeholder={isApprove ? 'Optional note to the worker…' : 'Reason for rejection…'}
          multiline
          style={{ minHeight: 110, textAlignVertical: 'top', marginBottom: 16 }}
        />
        <Button
          label={isApprove ? 'Approve request' : 'Confirm reject'}
          variant={isApprove ? 'primary' : 'danger'}
          loading={saving}
          onPress={submit}
        />
        <Pressable onPress={() => router.back()} style={styles.cancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginTop: 8,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 14 },
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.3 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16 },
  cancel: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { fontFamily: font.semibold, fontSize: 15, color: colors.teal },
});
