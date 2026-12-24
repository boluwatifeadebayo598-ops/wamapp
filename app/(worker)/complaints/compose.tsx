import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Screen, ScreenHeader, TextField } from '../../../src/components';
import { createComplaint } from '../../../src/lib/tickets';
import { ComplaintAttachmentPicker } from '../../../src/components/ComplaintAttachments';
import { uploadComplaintMedia, type ComplaintAttachment } from '../../../src/lib/complaintMedia';
import type { PickedMedia } from '../../../src/utils/mediaPicker';
import { colors, font, radius } from '../../../src/theme/tokens';

const TARGETS = [
  { value: 'hr' as const, label: 'HR' },
  { value: 'ceo' as const, label: 'CEO' },
  { value: 'hod' as const, label: 'HOD' },
  { value: 'bm' as const, label: 'Manager' },
];

export default function WorkerComplaintCompose() {
  const router = useRouter();
  const [to, setTo] = useState<(typeof TARGETS)[number]['value']>('hr');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [media, setMedia] = useState<PickedMedia[]>([]);
  const [progress, setProgress] = useState<string | null>(null);

  const send = () => {
    if (!title.trim() || !body.trim() || saving) return;
    void (async () => {
      setSaving(true);
      try {
        let attachments: ComplaintAttachment[] = [];
        if (media.length) {
          setProgress(`Uploading 0 of ${media.length}…`);
          const up = await uploadComplaintMedia(media, (d, t) => setProgress(`Uploading ${d} of ${t}…`));
          if ('error' in up) {
            Alert.alert('Could not upload', up.error);
            return;
          }
          attachments = up.attachments;
        }
        const res = await createComplaint({
          title: title.trim(),
          body: body.trim(),
          directedTo: to,
          ...(attachments.length ? { attachments } : {}),
        });
        if (!res.ok || !res.id) {
          Alert.alert('Could not send', res.error ?? 'Try again.');
          return;
        }
        router.replace({ pathname: '/(worker)/complaints/sent', params: { id: res.id } });
      } finally {
        setSaving(false);
        setProgress(null);
      }
    })();
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="New complaint" href="/(worker)/complaints" />
      <Text style={styles.p}>Goes up to HR / CEO / HOD / your Branch Manager — not a ticket</Text>

      <Text style={styles.label}>Send to</Text>
      <View style={styles.chips}>
        {TARGETS.map((t) => (
          <Pressable
            key={t.value}
            onPress={() => setTo(t.value)}
            style={[styles.chip, to === t.value && styles.chipOn]}
          >
            <Text style={[styles.chipText, to === t.value && styles.chipTextOn]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      <TextField
        label="Subject"
        value={title}
        onChangeText={setTitle}
        placeholder="Short title"
        style={{ marginBottom: 14 }}
      />
      <TextField
        label="Details"
        value={body}
        onChangeText={setBody}
        placeholder="Describe the issue…"
        multiline
        style={{ minHeight: 140, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <ComplaintAttachmentPicker items={media} onChange={setMedia} disabled={saving} />
      {progress ? <Text style={styles.p}>{progress}</Text> : null}
      <Button
        label="Send complaint"
        disabled={!title.trim() || !body.trim() || saving}
        loading={saving}
        onPress={send}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 16 },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: colors.soft,
  },
  chipOn: { backgroundColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  chipTextOn: { color: '#fff' },
});
