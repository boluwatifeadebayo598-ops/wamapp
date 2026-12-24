import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, Button, Screen, TextField, ScreenHeader } from '../../../src/components';
import { createGroup } from '../../../src/lib/chat';
import { colors, font, radius } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useDirectoryPeople } from '../../../src/hooks/useDirectoryPeople';

export default function CreateGroup() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const { people, loading, error: loadError, retry } = useDirectoryPeople(true);

  const toggle = (id: string) => {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  const create = () => {
    if (!name.trim() || selected.length === 0) {
      Alert.alert('Missing info', 'Enter a group name and add at least one person.');
      return;
    }
    void (async () => {
      setSaving(true);
      try {
        const res = await createGroup(name.trim(), selected);
        if (!res.ok || !res.id) {
          Alert.alert('Could not create group', res.error ?? 'Unknown error');
          return;
        }
        router.replace(`/(national)/chats/${res.id}`);
      } finally {
        setSaving(false);
      }
    })();
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Create group" />
      <Text style={styles.h}>Create group</Text>
      <TextField
        label="Group name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Ops leads"
        style={{ marginBottom: 16 }}
      />
      <Text style={styles.section}>Add people</Text>
      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginVertical: 16 }} />
      ) : loadError ? (
        <LoadErrorState error={loadError} onRetry={retry} title="People couldn’t load" />
      ) : people.length === 0 ? (
        <Text style={{ fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 20 }}>
          No colleagues yet — invite people or wait until they join this organisation.
        </Text>
      ) : (
        <View style={{ gap: 8, marginBottom: 20 }}>
          {people.map((w) => {
            const on = selected.includes(w.id);
            return (
              <Pressable key={w.id} style={[styles.row, on && styles.rowOn]} onPress={() => toggle(w.id)}>
                <Avatar initials={w.initials} userId={w.id} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{w.name}</Text>
                  <Text style={styles.meta}>
                    {w.role}{w.branch ? ` · ${w.branch}` : ''}
                  </Text>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      <Button
        label={saving ? 'Creating…' : 'Create group'}
        onPress={create}
        disabled={!name.trim() || selected.length === 0 || saving}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4, marginBottom: 16 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
  },
  rowOn: { borderColor: colors.teal, backgroundColor: colors.soft },
  name: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  checkMark: { color: '#fff', fontSize: 12, fontFamily: font.bold },
});
