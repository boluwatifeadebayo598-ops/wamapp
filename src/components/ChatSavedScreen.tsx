import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { LoadErrorState } from './LoadErrorState';
import { EmptyNote, KindTile } from './chat/ui';
import type { ChatKind } from '../data/mock';
import { friendlyChatError, loadSaved, saveMessage, type SavedItem } from '../lib/chatV2';
import { colors, font, radius } from '../theme/tokens';

const when = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** My private "Saved messages": what I bookmarked in any chat I can still read. Paged, newest saved first. */
export function ChatSavedScreen({ chatsBase }: { chatsBase: string }) {
  const router = useRouter();
  const [items, setItems] = useState<SavedItem[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const load = useCallback(async (append: boolean) => {
    try {
      const before = append ? items[items.length - 1]?.savedAt : null;
      const r = await loadSaved(before);
      if (!alive.current) return;
      setItems((prev) => (append ? [...prev, ...r.items] : r.items));
      setMore(r.hasMore);
      setError(null);
    } catch (e) {
      if (alive.current) setError(friendlyChatError(e instanceof Error ? e.message : String(e)));
    } finally {
      if (alive.current) {
        setLoading(false);
        setBusy(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  useEffect(() => {
    alive.current = true;
    void load(false);
    return () => {
      alive.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unsave = (it: SavedItem) => {
    setItems((p) => p.filter((x) => x.message.id !== it.message.id));
    saveMessage(it.message.id, false).catch(() => setItems((p) => [it, ...p]));
  };

  return (
    <Screen tabFriendly contentStyle={{ paddingHorizontal: 0 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <ScreenHeader title="Saved messages" href={chatsBase} />
        <Text style={st.h}>Saved messages</Text>
        <Text style={st.p}>Only you can see this list.</Text>
      </View>
      {loading ? <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} /> : null}
      <View style={{ paddingHorizontal: 16 }}>
        <LoadErrorState error={error} onRetry={() => void load(false)} hasData={items.length > 0} title="Saved messages couldn’t load" />
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.message.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (more && !busy) {
            setBusy(true);
            void load(true);
          }
        }}
        ListEmptyComponent={!loading && !error ? <EmptyNote icon="bookmark-outline" title="Nothing saved yet" body="Long-press any message and choose “Save for later”." /> : null}
        renderItem={({ item }) => (
          <Pressable style={st.card} onPress={() => router.push(`${chatsBase}/${item.channelId}` as never)} accessibilityRole="button">
            <View style={st.top}>
              <KindTile kind={item.channelKind as ChatKind} size={26} />
              <Text style={st.chat} numberOfLines={1}>{item.channelName ?? 'Chat'}</Text>
              <Text style={st.when}>{when(item.message.createdAt ?? item.savedAt)}</Text>
              <Pressable onPress={() => unsave(item)} hitSlop={10} accessibilityLabel="Remove from saved">
                <Ionicons name="bookmark" size={18} color={colors.gold} />
              </Pressable>
            </View>
            <Text style={st.from}>{item.message.fromMe ? 'You' : item.message.fromName ?? 'Someone'}</Text>
            <Text style={st.body} numberOfLines={4}>
              {item.message.deleted ? 'This message was deleted' : item.message.text || item.message.attachment || ''}
            </Text>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const st = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 10 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  chat: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  when: { fontFamily: font.regular, fontSize: 11.5, color: colors.muted },
  from: { fontFamily: font.semibold, fontSize: 12.5, color: colors.ink },
  body: { fontFamily: font.regular, fontSize: 14, color: colors.ink, marginTop: 2, lineHeight: 20 },
});
