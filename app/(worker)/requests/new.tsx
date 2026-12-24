import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Screen, ScreenHeader, TextField } from '../../../src/components';
import { createWorkerRequest } from '../../../src/lib/requests';
import { ComplaintAttachmentPicker } from '../../../src/components/ComplaintAttachments';
import { uploadAttachmentMedia, type ComplaintAttachment } from '../../../src/lib/complaintMedia';
import type { PickedMedia } from '../../../src/utils/mediaPicker';
import { colors, font, radius } from '../../../src/theme/tokens';

/** Suggestions only: tap one to fill the box, or just type anything. The request type is free text. */
const SUGGESTIONS = ['Leave', 'Travel', 'Lateness', 'Remote day', 'Wedding', 'Medical', 'Bereavement', 'Study', 'Childcare'];
const MAX_TYPE = 60;

export default function WorkerNewRequest() {
  const router = useRouter();
  const [type, setType] = useState('');
  const [dates, setDates] = useState('');
  const [detail, setDetail] = useState('');
  const [loading, setLoading] = useState(false);
  const [media, setMedia] = useState<PickedMedia[]>([]);
  const [progress, setProgress] = useState<string | null>(null);

  const typed = type.trim().replace(/\s+/g, ' ');
  const canSubmit = typed.length >= 2;

  const submit = async () => {
    if (!canSubmit) {
      Alert.alert('What is the request for?', 'Type what you are asking for, or tap one of the suggestions.');
      return;
    }
    setLoading(true);
    try {
      const label = typed.charAt(0).toUpperCase() + typed.slice(1);
      let attachments: ComplaintAttachment[] = [];
      if (media.length) {
        setProgress(`Uploading 0 of ${media.length}…`);
        const up = await uploadAttachmentMedia('request', media, (d, t) => setProgress(`Uploading ${d} of ${t}…`));
        if ('error' in up) {
          Alert.alert('Could not upload', up.error);
          return;
        }
        attachments = up.attachments;
      }
      const res = await createWorkerRequest({
        type: label,
        detail: detail.trim() || label,
        dates: dates.trim() || undefined,
        ...(attachments.length ? { attachments } : {}),
      });
      if (!res.ok || !res.id) {
        Alert.alert('Could not submit', res.error ?? 'Try again.');
        return;
      }
      router.replace(`/(worker)/requests/${res.id}`);
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="New request" href="/(worker)/requests" homeHref="/(worker)/home" />
      <Text style={styles.p}>Tell HR what you need. It goes to HR/Admin for a decision.</Text>

      <TextField
        label="What is this request for?"
        value={type}
        onChangeText={(t) => setType(t.slice(0, MAX_TYPE))}
        placeholder="e.g. Leave, Wedding, Medical appointment…"
        autoCapitalize="sentences"
        style={{ marginBottom: 10 }}
      />
      <View style={styles.chipsWrap}>
        {SUGGESTIONS.map((t) => {
          const on = typed.toLowerCase() === t.toLowerCase();
          return (
            <Pressable key={t} onPress={() => setType(t)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button">
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{t}</Text>
            </Pressable>
          );
        })}
      </View>

      <TextField
        label="Dates (optional)"
        value={dates}
        onChangeText={setDates}
        placeholder="e.g. 22–24 Sep 2026"
        hint="Write real dates, like 22–24 Sep 2026 or 22/09/2026 – 24/09/2026. For leave, start the request with “Leave” so approved days are counted on your standing."
        style={{ marginBottom: 14 }}
      />
      <TextField
        label="Notes (optional)"
        value={detail}
        onChangeText={setDetail}
        placeholder="Extra context for HR"
        multiline
        style={{ minHeight: 90, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <ComplaintAttachmentPicker items={media} onChange={setMedia} disabled={loading} />
      {progress ? <Text style={styles.p}>{progress}</Text> : null}
      <Button label="Submit request" loading={loading} disabled={!canSubmit} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 16 },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: colors.soft,
  },
  chipOn: { backgroundColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  chipTextOn: { color: '#fff' },
});
