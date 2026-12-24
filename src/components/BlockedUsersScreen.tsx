import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { confirmUnblock } from './chat/ReportSheet';
import { listBlockedPeople, useBlockedIds, type BlockedPerson } from '../lib/blocks';
import { colors, font, radius } from '../theme/tokens';

/** Profile → Blocked users: everyone I blocked, with Unblock. Back returns to the screen I came from. */
export function BlockedUsersScreen() {
  const router = useRouter();
  const blocked = useBlockedIds();
  const [people, setPeople] = useState<BlockedPerson[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await listBlockedPeople();
    setPeople(r.people);
    setError(r.error ?? null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // An unblock (here or elsewhere) drops the row at once.
  const shown = (people ?? []).filter((p) => blocked.has(p.id));

  return (
    <Screen scroll>
      <ScreenHeader title="Blocked users" onBack={() => (router.canGoBack() ? router.back() : router.replace('/' as never))} />
      <Text style={styles.intro}>You do not see messages from people you block, and they cannot send you direct messages. Unblock to undo.</Text>
      {people === null ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 40 }} />
      ) : shown.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No blocked users</Text>
          <Text style={styles.emptyBody}>To block someone, long-press one of their messages or open their profile in chat.</Text>
          {error ? <Text style={styles.emptyBody}>{error}</Text> : null}
        </View>
      ) : (
        <View style={styles.card}>
          {shown.map((p, i) => (
            <View key={p.id} style={[styles.row, i < shown.length - 1 && styles.border]}>
              <Avatar initials={p.initials} userId={p.id} size={40} />
              <Text style={styles.name} numberOfLines={1}>
                {p.name}
              </Text>
              <Button label="Unblock" variant="secondary" onPress={() => confirmUnblock(p.id, p.name)} />
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19, marginBottom: 14 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  name: { flex: 1, fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  emptyTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6, lineHeight: 18 },
});
