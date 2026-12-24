import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Chip, Screen, ScreenHeader } from '../../../src/components';
import { worker, type ComplaintItem } from '../../../src/data/mock';
import { useCachedDetail } from '../../../src/hooks/useCachedDetail';
import { peekComplaint } from '../../../src/lib/cachedLookup';
import { resolveComplaintItem } from '../../../src/lib/tickets';
import { getAuthUserId } from '../../../src/lib/session';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { ComplaintAttachmentsView } from '../../../src/components/ComplaintAttachments';

export default function WorkerComplaintDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [uid, setUid] = useState<string | null>(null);
  const [live, setLive] = useState(true);
  const { item: c, loading } = useCachedDetail<ComplaintItem>({
    id: String(id),
    label: 'complaint.mine',
    seed: () => peekComplaint(String(id)),
    load: async () => {
      const [{ complaint, live: isLive }, authId] = await Promise.all([resolveComplaintItem(String(id)), getAuthUserId()]);
      setLive(isLive);
      setUid(authId);
      return complaint;
    },
  });
  // the seeded row comes from MY complaint list, so ownership is already known; the check below still runs after the refresh
  React.useEffect(() => {
    void getAuthUserId().then(setUid);
  }, []);

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Complaint" href="/(worker)/complaints" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  const owns =
    !!c && (live ? (!!uid && c.fromId === uid) : c.fromId === worker.workerId);

  if (!c || !owns) {
    return (
      <Screen>
        <ScreenHeader title="Complaint" href="/(worker)/complaints" />
        <Text>Complaint not found</Text>
      </Screen>
    );
  }

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={c.code ?? 'Complaint'} href="/(worker)/complaints" />
      <Chip
        label={c.status === 'open' ? 'Open' : 'Responded'}
        tone={c.status === 'open' ? 'warning' : 'success'}
        style={{ marginBottom: 10 }}
      />
      <Text style={styles.h}>{c.title}</Text>
      <Text style={styles.at}>
        To {c.directedTo === 'bm' ? 'Manager' : c.directedTo === 'both' ? 'CEO + HR' : c.directedTo.toUpperCase()} · {c.submittedAt}
      </Text>
      <View style={styles.card}>
        <Text style={styles.body}>{c.body}</Text>
      </View>
      <ComplaintAttachmentsView complaintId={c.id} />
      {c.response ? (
        <>
          <Text style={styles.section}>Response</Text>
          <View style={[styles.card, { backgroundColor: colors.soft }]}>
            <Text style={styles.body}>{c.response}</Text>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  at: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 6, marginBottom: 16 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 12,
    ...shadow.card,
  },
  body: { fontFamily: font.regular, fontSize: 15, color: colors.ink, lineHeight: 22 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
});
