import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { friendlyChatError, searchInChat, type InChatHit } from '../../lib/chatV2';
import { colors, font } from '../../theme/tokens';

const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Search bar + results that cover the message list while open. Indexed full-text search in this chat only. */
export function InChatSearch({ channelId, onClose, onPick }: { channelId: string; onClose: () => void; onPick: (hit: InChatHit) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<InChatHit[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const paging = useRef(false);

  useEffect(() => {
    const term = q.trim();
    const mine = ++seq.current;
    if (!term) {
      setHits([]);
      setMore(false);
      return;
    }
    setBusy(true);
    const t = setTimeout(() => {
      searchInChat(channelId, term)
        .then((r) => {
          if (seq.current !== mine) return;
          setHits(r.items);
          setMore(r.hasMore);
          setError(null);
        })
        .catch((e) => seq.current === mine && setError(friendlyChatError(e instanceof Error ? e.message : String(e))))
        .finally(() => seq.current === mine && setBusy(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, channelId]);

  const loadMore = () => {
    if (!more || paging.current || !hits.length) return;
    paging.current = true;
    const mine = seq.current;
    searchInChat(channelId, q.trim(), hits[hits.length - 1].created_at)
      .then((r) => {
        if (seq.current !== mine) return;
        setHits((p) => [...p, ...r.items]);
        setMore(r.hasMore);
      })
      .catch(() => undefined)
      .finally(() => {
        paging.current = false;
      });
  };

  return (
    <View style={st.wrap}>
      <View style={st.bar}>
        <Ionicons name="search" size={17} color={colors.muted} />
        <TextInput style={st.input} value={q} onChangeText={setQ} placeholder="Search in this chat" placeholderTextColor={colors.muted} autoFocus autoCorrect={false} returnKeyType="search" />
        {busy ? <ActivityIndicator size="small" color={colors.teal} /> : null}
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close search">
          <Text style={st.cancel}>Cancel</Text>
        </Pressable>
      </View>
      {error ? <Text style={st.err}>{error}</Text> : null}
      <FlatList
        data={hits}
        keyExtractor={(h) => h.id}
        keyboardShouldPersistTaps="handled"
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={q.trim() && !busy && !error ? <Text style={st.empty}>No messages match “{q.trim()}”.</Text> : null}
        renderItem={({ item }) => (
          <Pressable style={st.row} onPress={() => onPick(item)} accessibilityRole="button">
            <Text style={st.meta}>
              {item.sender_name ?? 'Someone'} · {when(item.created_at)}
              {item.parent_id ? ' · in a thread' : ''}
            </Text>
            <Text style={st.body} numberOfLines={3}>{item.body || item.media_name}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.bg, zIndex: 5 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, paddingHorizontal: 14, height: 44, borderRadius: 22, backgroundColor: colors.soft },
  input: { flex: 1, fontFamily: font.regular, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  cancel: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  row: { paddingHorizontal: 18, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: colors.surface },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  body: { fontFamily: font.regular, fontSize: 14.5, color: colors.ink, marginTop: 2, lineHeight: 20 },
  empty: { textAlign: 'center', color: colors.muted, fontFamily: font.regular, padding: 30 },
  err: { fontFamily: font.regular, fontSize: 12.5, color: colors.danger, marginHorizontal: 16 },
});
