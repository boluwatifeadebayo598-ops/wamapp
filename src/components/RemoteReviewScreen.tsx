import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Screen, TextField, ScreenHeader } from './index';
import { useCachedDetail } from '../hooks/useCachedDetail';
import { peekRequest } from '../lib/cachedLookup';
import { applyRequestDecisionToCaches } from '../lib/requests';
import { decideRemoteLive, remoteFromRequest, resolveRemote, type RemotePendingItem } from '../lib/remotes';
import { colors, font, layout, radius } from '../theme/tokens';

type Props = {
  /** Where "back" and the post-decision redirect go, e.g. "/(hr)/remotes" or "/(ceo)/locations/remote-pending". */
  listHref: string;
  title?: string;
  /** HR/Admin and CEO decide; nobody else reaches this screen with buttons. */
  canDecide: boolean;
};

/** Review a Remote day / Lateness / Home location request. Same screen for HR/Admin and the CEO. */
export function RemoteReviewScreen({ listHref, title = 'Review remote', canDecide }: Props) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const rid = String(id);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');

  const { item: r, loading, setItem } = useCachedDetail<RemotePendingItem>({
    id: rid,
    label: 'remote',
    seed: () => {
      const req = peekRequest(rid);
      return req ? remoteFromRequest(req) : null;
    },
    load: async () => (await resolveRemote(rid)).item,
  });

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title={title} href={listHref} />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  if (!r) {
    return (
      <Screen>
        <ScreenHeader title={title} href={listHref} />
        <Text>Not found</Text>
      </Screen>
    );
  }

  const decide = async (ok: boolean) => {
    if (r.status !== 'pending') {
      Alert.alert('Already decided', `This request is ${r.status}.`);
      return;
    }
    setSaving(true);
    try {
      const status = ok ? 'approved' : 'rejected';
      const res = await decideRemoteLive(r.id, status, note.trim() || undefined, { workerId: r.workerId, type: r.type });
      if (!res.ok) {
        Alert.alert('Update failed', res.error ?? 'Try again.');
        return;
      }
      applyRequestDecisionToCaches(r.id, status, note);
      setItem({ ...r, status });
      Alert.alert(ok ? 'Approved' : 'Rejected', `${r.label} for ${r.workerName}`);
      router.dismissTo(listHref as never);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={title} href={listHref} />
      <Text style={styles.h}>{r.label}</Text>
      <Text style={styles.p}>
        {r.workerName} · {r.submittedAt}
        {r.status !== 'pending' ? ` · ${r.status}` : ''}
      </Text>
      <View style={styles.card}>
        <Text style={styles.k}>Detail</Text>
        <Text style={styles.v}>{r.address}</Text>
        {r.coords ? (
          <>
            <Text style={[styles.k, { marginTop: 10 }]}>Coordinates</Text>
            <Text style={styles.v}>
              {r.coords.lat}, {r.coords.lng}
            </Text>
          </>
        ) : null}
        {r.note ? (
          <>
            <Text style={[styles.k, { marginTop: 10 }]}>Note</Text>
            <Text style={styles.v}>{r.note}</Text>
          </>
        ) : null}
      </View>
      {r.status === 'pending' && canDecide ? (
        <>
          <TextField
            label="Response note"
            value={note}
            onChangeText={setNote}
            placeholder="Optional note…"
            style={{ marginBottom: 16 }}
          />
          <Button label="Approve" variant="success" loading={saving} onPress={() => decide(true)} style={{ marginBottom: 10 }} />
          <Button label="Reject" variant="danger" loading={saving} onPress={() => decide(false)} />
        </>
      ) : r.status === 'pending' ? (
        <Text style={styles.done}>Only HR/Admin and the CEO can approve or reject this.</Text>
      ) : (
        <Text style={styles.done}>Already {r.status}. Decisions are final.</Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 14 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: layout.cardGap,
  },
  k: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  v: { fontFamily: font.medium, fontSize: 14, color: colors.ink, marginTop: 2 },
  done: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4 },
});
