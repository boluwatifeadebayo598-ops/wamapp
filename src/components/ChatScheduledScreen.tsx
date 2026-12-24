import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { LoadErrorState } from './LoadErrorState';
import { EmptyNote } from './chat/ui';
import { cancelScheduled, friendlyChatError, listScheduled, runDueScheduled, type ScheduledItem } from '../lib/chatV2';
import { colors, font, radius } from '../theme/tokens';

const fmt = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Messages I scheduled to send later (all chats, or one). Pending ones can be cancelled. */
export function ChatScheduledScreen({ chatsBase }: { chatsBase: string }) {
  const [items, setItems] = useState<ScheduledItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      await runDueScheduled(); // anything already due goes out now (when the server has no timer)
      setItems(await listScheduled());
      setError(null);
    } catch (e) {
      setError(friendlyChatError(e instanceof Error ? e.message : String(e)));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const cancel = (it: ScheduledItem) =>
    Alert.alert('Cancel this scheduled message?', it.body.slice(0, 120), [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel message',
        style: 'destructive',
        onPress: () => {
          setItems((p) => p.map((x) => (x.id === it.id ? { ...x, status: 'cancelled' } : x)));
          cancelScheduled(it.id).catch((e) => {
            void load();
            Alert.alert('Could not cancel', friendlyChatError(e instanceof Error ? e.message : String(e)));
          });
        },
      },
    ]);

  return (
    <Screen tabFriendly contentStyle={{ paddingHorizontal: 0 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <ScreenHeader title="Scheduled" href={chatsBase} />
        <Text style={st.h}>Scheduled messages</Text>
        <Text style={st.p}>They send automatically at the time you chose.</Text>
      </View>
      {loading ? <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} /> : null}
      <View style={{ paddingHorizontal: 16 }}>
        <LoadErrorState error={error} onRetry={() => void load()} hasData={items.length > 0} title="Scheduled messages couldn’t load" />
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListEmptyComponent={!loading && !error ? <EmptyNote icon="time-outline" title="Nothing scheduled" body="Hold the Send button in a chat, then pick a time." /> : null}
        renderItem={({ item }) => (
          <View style={st.card}>
            <View style={st.top}>
              <Text style={st.chat} numberOfLines={1}>{item.channel_name ?? 'Chat'}</Text>
              <Text style={[st.status, item.status === 'failed' && { color: colors.danger }, item.status === 'sent' && { color: colors.success }]}>
                {item.status === 'pending' ? fmt(item.send_at) : item.status === 'sent' ? 'Sent' : item.status === 'cancelled' ? 'Cancelled' : 'Failed'}
              </Text>
            </View>
            <Text style={st.body} numberOfLines={4}>{item.body}</Text>
            {item.status === 'failed' && item.error ? <Text style={st.err}>{item.error}</Text> : null}
            {item.status === 'pending' ? (
              <Pressable onPress={() => cancel(item)} style={st.cancel} accessibilityRole="button">
                <Text style={st.cancelText}>Cancel</Text>
              </Pressable>
            ) : null}
          </View>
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
  status: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  body: { fontFamily: font.regular, fontSize: 14, color: colors.ink, lineHeight: 20 },
  err: { fontFamily: font.regular, fontSize: 12, color: colors.danger, marginTop: 4 },
  cancel: { alignSelf: 'flex-start', marginTop: 8, paddingVertical: 6 },
  cancelText: { fontFamily: font.semibold, fontSize: 13, color: colors.danger },
});
