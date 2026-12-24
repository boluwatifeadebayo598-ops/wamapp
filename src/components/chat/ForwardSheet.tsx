import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KindTile, Sheet } from './ui';
import type { ChatThread } from '../../data/mock';
import { rowTitle } from '../../lib/chatListModel';
import { colors, font } from '../../theme/tokens';

/** Pick where to forward a message to: any chat the person can post in. */
export function ForwardSheet({ visible, threads, exclude, onClose, onPick }: { visible: boolean; threads: ChatThread[]; exclude?: string; onClose: () => void; onPick: (t: ChatThread) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return threads
      .filter((t) => !t.archived && t.canPost !== false && t.id !== exclude)
      .filter((t) => !ql || t.title.toLowerCase().includes(ql))
      .slice(0, 80);
  }, [threads, q, exclude]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Forward to…" keyboard maxHeight={0.8}>
      <TextInput style={st.search} placeholder="Search chats" placeholderTextColor={colors.muted} value={q} onChangeText={setQ} autoCorrect={false} />
      <FlatList
        data={list}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 380 }}
        renderItem={({ item: t }) => (
          <Pressable style={st.row} onPress={() => onPick(t)} accessibilityRole="button">
            <KindTile kind={t.kind} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={st.title} numberOfLines={1}>{rowTitle(t)}</Text>
              <Text style={st.sub} numberOfLines={1}>{t.subtitle}</Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={<Text style={st.empty}>No chats found.</Text>}
      />
    </Sheet>
  );
}

const st = StyleSheet.create({
  search: { backgroundColor: colors.bg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontFamily: font.regular, fontSize: 15, color: colors.ink, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  empty: { textAlign: 'center', color: colors.muted, fontFamily: font.regular, padding: 20 },
});
