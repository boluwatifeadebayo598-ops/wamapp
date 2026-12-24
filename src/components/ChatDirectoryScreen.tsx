import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar } from './Avatar';
import { LoadErrorState } from './LoadErrorState';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { getChatHomeMeta } from '../lib/chat';
import { resolveDmChannel } from '../lib/openDm';
import { directoryPage, friendlyChatError, type DirectoryRow } from '../lib/chatV2';
import { useDirectoryPeople } from '../hooks/useDirectoryPeople';
import { colors, font, radius } from '../theme/tokens';

export type ChatDirectoryScreenProps = {
  /** e.g. "/(worker)/chats" — back link + DM navigation base */
  chatsBase: string;
};

function inviteHrefForChatsBase(chatsBase: string): string | null {
  if (chatsBase.startsWith('/(ceo)')) return '/(ceo)/people/activation';
  if (chatsBase.startsWith('/(hr)')) return '/(hr)/people/activation';
  return null;
}

// First page of the unfiltered directory, kept for the session so the screen opens instantly.
let firstPage: { items: DirectoryRow[]; hasMore: boolean; hasBranches: boolean } | null = null;

/** Chat v2 directory: the database searches (name, job title, department, branch) and returns 30 at a time. Works for 10,000+ people. */
function PagedDirectory({ chatsBase }: ChatDirectoryScreenProps) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<DirectoryRow[]>(firstPage?.items ?? []);
  const [more, setMore] = useState(firstPage?.hasMore ?? false);
  const [hasBranches, setHasBranches] = useState(firstPage?.hasBranches ?? false);
  const [loading, setLoading] = useState(!firstPage);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const seq = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    const mine = ++seq.current;
    busy.current = false;
    const t = setTimeout(() => {
      directoryPage(q.trim(), 0).then(
        (r) => {
          if (seq.current !== mine) return;
          setRows(r.items);
          setMore(r.hasMore);
          setHasBranches(r.hasBranches);
          setError(null);
          if (!q.trim()) firstPage = r;
        },
        (e) => seq.current === mine && setError(friendlyChatError(e instanceof Error ? e.message : String(e))),
      ).finally(() => seq.current === mine && setLoading(false));
    }, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q]);

  const loadMore = () => {
    if (!more || busy.current) return;
    busy.current = true;
    const mine = seq.current;
    directoryPage(q.trim(), rows.length)
      .then((r) => {
        if (seq.current !== mine) return;
        setRows((p) => [...p, ...r.items.filter((x) => !p.some((y) => y.id === x.id))]);
        setMore(r.hasMore);
      })
      .catch(() => undefined)
      .finally(() => {
        busy.current = false;
      });
  };

  const openDm = async (userId: string) => {
    if (opening) return;
    setOpening(userId);
    try {
      const res = await resolveDmChannel(userId);
      if (!res.ok || !res.id) return Alert.alert('Could not open DM', res.error ?? 'Unknown error');
      router.push(`${chatsBase}/${res.id}` as never);
    } finally {
      setOpening(null);
    }
  };

  return (
    <Screen tabFriendly>
      <ScreenHeader title="Directory" href={chatsBase} />
      <Text style={styles.h}>Directory</Text>
      <Text style={styles.p}>Search anyone you can message</Text>
      <TextInput style={styles.search} placeholder="Search by name, role or department" placeholderTextColor={colors.muted} value={q} onChangeText={setQ} autoCorrect={false} autoCapitalize="none" />
      {error ? <Text style={[styles.meta, { color: colors.danger, marginBottom: 8 }]}>{error}</Text> : null}
      {loading ? <ActivityIndicator color={colors.teal} style={{ marginTop: 16 }} /> : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListEmptyComponent={!loading && !error ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{q.trim() ? 'No people found' : 'No colleagues yet'}</Text>
            <Text style={styles.emptyBody}>{q.trim() ? `No one matches “${q.trim()}”.` : 'Colleagues appear here after they join your organisation.'}</Text>
          </View>
        ) : null}
        renderItem={({ item: w }) => (
          <Pressable style={styles.row} onPress={() => void openDm(w.id)}>
            <Avatar initials={w.initials || w.name.slice(0, 2).toUpperCase()} userId={w.id} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{w.name}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {[w.job_title || w.role, w.department, hasBranches ? w.branch : null].filter(Boolean).join(' · ')}
                {opening === w.id ? ' · opening…' : ''}
              </Text>
            </View>
          </Pressable>
        )}
      />
    </Screen>
  );
}

export function ChatDirectoryScreen(props: ChatDirectoryScreenProps) {
  return getChatHomeMeta().v2 ? <PagedDirectory {...props} /> : <LegacyDirectory {...props} />;
}

function LegacyDirectory({ chatsBase }: ChatDirectoryScreenProps) {
  const router = useRouter();
  const inviteHref = inviteHrefForChatsBase(chatsBase);
  const [q, setQ] = useState('');
  const { people, live, loading, error: loadError, retry } = useDirectoryPeople(false);
  const [opening, setOpening] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!q.trim()) return people;
    const qq = q.toLowerCase();
    return people.filter(
      (w) => w.name.toLowerCase().includes(qq) || w.role.toLowerCase().includes(qq),
    );
  }, [q, people]);

  const openDm = (userId: string) => {
    if (opening) return;
    void (async () => {
      setOpening(userId);
      try {
        const res = await resolveDmChannel(userId);
        if (!res.ok || !res.id) {
          Alert.alert('Could not open DM', res.error ?? 'Unknown error');
          return;
        }
        router.push(`${chatsBase}/${res.id}` as never);
      } finally {
        setOpening(null);
      }
    })();
  };

  const searching = q.trim().length > 0;

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Directory" href={chatsBase} />
      <Text style={styles.h}>Directory</Text>
      <Text style={styles.p}>
        People you can message · not a Team directory
        {live ? ' · live' : ''}
      </Text>
      <TextInput
        style={styles.search}
        placeholder="Search people"
        placeholderTextColor={colors.muted}
        value={q}
        onChangeText={setQ}
        autoCorrect={false}
        autoCapitalize="none"
      />
      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 16 }} />
      ) : (
        <View style={{ gap: 8 }}>
          <LoadErrorState
            error={loadError}
            onRetry={retry}
            hasData={people.length > 0}
            title="Directory couldn’t load"
          />

          {!loadError && people.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No colleagues yet</Text>
              <Text style={styles.emptyBody}>
                Colleagues appear here after they join the same organisation — via an invite from
                CEO/HR, or by finishing onboarding into this org. Solo founders only see themselves
                (hidden here), so an empty Directory is expected until someone else joins.
              </Text>
              {inviteHref ? (
                <Pressable style={styles.cta} onPress={() => router.push(inviteHref as never)}>
                  <Text style={styles.ctaText}>Invite a colleague</Text>
                </Pressable>
              ) : (
                <Text style={styles.emptyBody}>
                  Ask your CEO or HR to invite you from People (sign in with that email).
                </Text>
              )}
            </View>
          ) : null}

          {!loadError && people.length > 0 && filtered.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No people found</Text>
              <Text style={styles.emptyBody}>
                No one matches “{q.trim()}”. Clear search to see {people.length} colleague
                {people.length === 1 ? '' : 's'}.
              </Text>
            </View>
          ) : null}

          {filtered.map((w) => (
            <Pressable key={w.id} style={styles.row} onPress={() => openDm(w.id)}>
              <Avatar initials={w.initials} userId={w.id} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{w.name}</Text>
                <Text style={styles.meta}>
                  {w.role}
                  {w.branch ? ` · ${w.branch}` : ''}
                  {opening === w.id ? ' · opening…' : ''}
                </Text>
              </View>
            </Pressable>
          ))}

          {!loadError && !searching && people.length > 0 ? (
            <Text style={styles.count}>
              {people.length} colleague{people.length === 1 ? '' : 's'}
            </Text>
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 12 },
  search: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.ink,
    marginBottom: 12,
  },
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
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { paddingVertical: 28, paddingHorizontal: 8, alignItems: 'center' },
  emptyTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  emptyBody: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  banner: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    marginBottom: 4,
  },
  bannerTitle: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  bannerBody: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 4,
    lineHeight: 17,
  },
  count: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 4,
  },
  cta: {
    marginTop: 14,
    backgroundColor: colors.teal,
    borderRadius: radius.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  ctaText: { fontFamily: font.semibold, fontSize: 14, color: '#fff' },
});
