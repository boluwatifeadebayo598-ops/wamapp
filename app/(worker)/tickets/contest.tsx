import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Icon, Screen, ScreenHeader, TextField } from '../../../src/components';
import { worker, type TicketItem } from '../../../src/data/mock';
import { applyTicketAction, resolveTicketItem } from '../../../src/lib/tickets';
import { getAuthUserId } from '../../../src/lib/session';
import { AttachPhoto } from '../../../src/components/AttachPhoto';
import { noteWithPhoto } from '../../../src/lib/ticketAttachment';
import { uploadTicketPhoto } from '../../../src/lib/ticketPhoto';
import type { PickedPhoto } from '../../../src/lib/ticketPhoto';
import { colors, font, radius } from '../../../src/theme/tokens';

export default function WorkerTicketContest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [t, setT] = useState<TicketItem | null>(null);
  const [live, setLive] = useState(false);
  const [uid, setUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void (async () => {
        const [{ ticket, live: isLive }, authId] = await Promise.all([
          resolveTicketItem(String(id)),
          getAuthUserId(),
        ]);
        if (!active) return;
        setT(ticket);
        setLive(isLive);
        setUid(authId);
        setLoading(false);
      })();
      return () => {
        active = false;
      };
    }, [id]),
  );

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Contest ticket" href="/(worker)/tickets" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  const owns =
    !!t &&
    (live ? (!!uid && t.workerId === uid) : t.workerId === worker.workerId);

  if (!t || !owns) {
    return (
      <Screen>
        <ScreenHeader title="Contest ticket" href="/(worker)/tickets" />
        <Text>Ticket not found</Text>
      </Screen>
    );
  }

  const submit = () => {
    if (!reason.trim() || saving) return;
    void (async () => {
      setSaving(true);
      try {
        let path: string | null = null;
        if (photo) {
          const up = await uploadTicketPhoto(t.id, photo);
          if ('error' in up) {
            Alert.alert('Photo not uploaded', up.error);
            return;
          }
          path = up.path;
        }
        const res = await applyTicketAction(t.id, 'contest', noteWithPhoto(reason.trim().slice(0, 240), path));
        if (!res.ok) {
          Alert.alert('Could not contest', res.error ?? 'Try again.');
          return;
        }
        router.dismissTo(`/(worker)/tickets/${t.id}`);
      } finally {
        setSaving(false);
      }
    })();
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Contest ticket" href={`/(worker)/tickets/${t.id}`} />

      <View style={styles.warn}>
        <Icon name="alert" size={18} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={styles.warnTitle}>Contest returns to HR</Text>
          <Text style={styles.warnBody}>HR will Uphold or Dismiss. Explain clearly.</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={[styles.row, styles.border]}>
          <Text style={styles.k}>Ticket</Text>
          <Text style={styles.v}>
            {t.code ?? t.id} · {t.title.split('·')[0]?.trim()}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.k}>Category</Text>
          <Text style={styles.v}>{t.category}</Text>
        </View>
      </View>

      <TextField
        label="Why are you contesting?"
        placeholder="Explain what happened so HR can decide"
        value={reason}
        onChangeText={setReason}
        multiline
        style={{ minHeight: 140, textAlignVertical: 'top', marginBottom: 14 }}
      />

      <Text style={styles.attachLabel}>Attachment (optional)</Text>
      <AttachPhoto photo={photo} onChange={setPhoto} disabled={saving} />

      <Button
        label="Submit contest"
        variant="danger"
        disabled={!reason.trim() || saving}
        loading={saving}
        onPress={submit}
        style={{ marginTop: 8 }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  warn: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.softWarn,
    borderRadius: radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDBA74',
    marginBottom: 14,
  },
  warnTitle: { fontFamily: font.semibold, fontSize: 13, color: '#9A3412' },
  warnBody: { fontFamily: font.regular, fontSize: 12, color: '#9A3412', marginTop: 2 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 16,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  k: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  v: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, textAlign: 'right', flex: 1 },
  attachLabel: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, marginBottom: 8 },
  attach: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 12,
  },
  attachIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachName: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  attachMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
});
