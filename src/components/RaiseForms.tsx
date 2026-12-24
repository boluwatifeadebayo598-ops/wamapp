import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Button } from './Button';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { TextField } from './TextField';
import { getOrgPerson } from '../lib/people';
import { issueCertificate, savePrivateNote, sendCommendation } from '../lib/raise';
import { colors, font } from '../theme/tokens';

function useWorkerName(workerId: string) {
  const [name, setName] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setBooting(true);
      void getOrgPerson(String(workerId)).then(({ person }) => {
        if (!active) return;
        setName(person?.name ?? null);
        setBooting(false);
      });
      return () => {
        active = false;
      };
    }, [workerId]),
  );

  return { name, booting };
}

export function RaiseNoteForm({ visibilityHint }: { visibilityHint?: string }) {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();
  const id = String(workerId ?? '');
  const { name, booting } = useWorkerName(id);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const res = await savePrivateNote({ workerId: id, note: text });
      if (!res.ok) {
        Alert.alert('Could not save', res.error ?? 'Try again.');
        return;
      }
      Alert.alert(
        'Saved',
        res.usedLive
          ? 'Private note stored for CEO/HR (notice · HR audience).'
          : 'Private note stored (demo).',
      );
      router.back();
    } finally {
      setLoading(false);
    }
  };

  if (booting) {
    return (
      <Screen>
        <ScreenHeader title="Private note" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Private note" />
      <Text style={styles.h}>Private note</Text>
      <Text style={styles.p}>
        {visibilityHint ?? 'Visible to CEO / HR only'} · {name ?? 'worker'}
      </Text>
      <TextField
        label="Note"
        value={text}
        onChangeText={setText}
        placeholder="Internal observation…"
        multiline
        style={{ minHeight: 120, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <Button label="Save note" disabled={!text.trim()} loading={loading} onPress={submit} />
    </Screen>
  );
}

export function RaiseCommendationForm() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();
  const id = String(workerId ?? '');
  const { name, booting } = useWorkerName(id);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const res = await sendCommendation({ workerId: id, message: text });
      if (!res.ok) {
        Alert.alert('Could not send', res.error ?? 'Try again.');
        return;
      }
      Alert.alert(
        'Sent',
        res.usedLive ? 'Commendation sent.' : 'Commendation recorded (demo).',
      );
      router.back();
    } finally {
      setLoading(false);
    }
  };

  if (booting) {
    return (
      <Screen>
        <ScreenHeader title="Commendation" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Commendation" />
      <Text style={styles.h}>Commendation</Text>
      <Text style={styles.p}>Public recognition for {name ?? 'worker'}</Text>
      <TextField
        label="Message"
        value={text}
        onChangeText={setText}
        placeholder="What did they do well?"
        multiline
        style={{ minHeight: 120, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <Button
        label="Send commendation"
        disabled={!text.trim()}
        loading={loading}
        onPress={submit}
      />
    </Screen>
  );
}

export function RaiseCertificateForm() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();
  const id = String(workerId ?? '');
  const { name, booting } = useWorkerName(id);
  const [title, setTitle] = useState('Certificate of Excellence');
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!title.trim() || !text.trim()) return;
    setLoading(true);
    try {
      const res = await issueCertificate({
        workerId: id,
        title,
        citation: text,
      });
      if (!res.ok) {
        Alert.alert('Could not issue', res.error ?? 'Try again.');
        return;
      }
      Alert.alert(
        'Issued',
        res.usedLive
          ? 'Certificate recorded as a pinned individual notice (no PDF yet).'
          : 'Certificate stub recorded (demo).',
      );
      router.back();
    } finally {
      setLoading(false);
    }
  };

  if (booting) {
    return (
      <Screen>
        <ScreenHeader title="Certificate" />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Certificate" />
      <Text style={styles.h}>Certificate</Text>
      <Text style={styles.p}>Issue to {name ?? 'worker'}</Text>
      <TextField label="Title" value={title} onChangeText={setTitle} style={{ marginBottom: 12 }} />
      <TextField
        label="Citation"
        value={text}
        onChangeText={setText}
        placeholder="For outstanding contribution…"
        multiline
        style={{ minHeight: 100, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <Button
        label="Issue certificate"
        disabled={!title.trim() || !text.trim()}
        loading={loading}
        onPress={submit}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16 },
});
