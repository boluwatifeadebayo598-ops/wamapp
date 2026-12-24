import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '../Avatar';
import { EmptyNote, KindTile } from './ui';
import type { ChatKind, ChatThread } from '../../data/mock';
import { searchAll, type SearchResults } from '../../lib/chatV2';
import { colors, font, radius } from '../../theme/tokens';

const EMPTY: SearchResults = { messages: [], files: [], people: [], chats: [], departments: [], branches: [], hasBranches: false };

function when(iso: string): string {
  const d = new Date(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={st.sec}>{title}</Text>
      <View style={st.card}>{children}</View>
    </View>
  );
}

/**
 * Global chat search: chats you are in (instant, from the list on screen) + people, messages, files, departments and branches
 * from the server (indexed full-text search; the database only returns what this person is allowed to read).
 */
export function ChatSearchPanel({
  q,
  threads,
  onOpenChat,
  onOpenPerson,
}: {
  q: string;
  threads: ChatThread[];
  onOpenChat: (channelId: string) => void;
  onOpenPerson: (userId: string) => void;
}) {
  const [res, setRes] = useState<SearchResults>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const query = q.trim();

  useEffect(() => {
    if (!query) {
      setRes(EMPTY);
      return;
    }
    const mine = ++seq.current;
    setBusy(true);
    const t = setTimeout(() => {
      searchAll(query)
        .then((r) => {
          if (seq.current !== mine) return;
          setRes(r);
          setError(null);
        })
        .catch((e) => {
          if (seq.current === mine) setError(e instanceof Error ? e.message : 'Search failed.');
        })
        .finally(() => {
          if (seq.current === mine) setBusy(false);
        });
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  // chats on screen match instantly, before the server answers
  const localChats = useMemo(() => {
    const ql = query.toLowerCase();
    return threads.filter((t) => !t.archived && (t.title.toLowerCase().includes(ql) || (t.deptName ?? '').toLowerCase().includes(ql) || (t.branchName ?? '').toLowerCase().includes(ql))).slice(0, 8);
  }, [query, threads]);

  const nothing = !busy && !error && localChats.length + res.people.length + res.messages.length + res.files.length + res.departments.length + res.branches.length === 0;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" onScrollBeginDrag={Keyboard.dismiss} contentContainerStyle={{ paddingBottom: 40 }}>
      {busy ? <ActivityIndicator color={colors.teal} size="small" style={{ alignSelf: 'flex-end', marginBottom: 6 }} /> : null}
      {error ? <Text style={st.err}>{error}</Text> : null}

      {localChats.length ? (
        <Section title="CHATS">
          {localChats.map((t) => (
            <Pressable key={t.id} style={st.row} onPress={() => onOpenChat(t.id)}>
              <KindTile kind={t.kind as ChatKind} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={st.title} numberOfLines={1}>{t.title}</Text>
                <Text style={st.sub} numberOfLines={1}>{t.subtitle}</Text>
              </View>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {res.people.length ? (
        <Section title="PEOPLE">
          {res.people.map((p) => (
            <Pressable key={p.id} style={st.row} onPress={() => onOpenPerson(p.id)}>
              <Avatar initials={p.initials || p.name.slice(0, 2).toUpperCase()} userId={p.id} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={st.title} numberOfLines={1}>{p.name}</Text>
                <Text style={st.sub} numberOfLines={1}>{[p.job_title || p.role, p.department, res.hasBranches ? p.branch : null].filter(Boolean).join(' · ')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.muted} />
            </Pressable>
          ))}
        </Section>
      ) : null}

      {res.departments.length || res.branches.length ? (
        <Section title={res.branches.length ? 'DEPARTMENTS & BRANCHES' : 'DEPARTMENTS'}>
          {[...res.branches.map((b) => ({ ...b, kind: 'branch' as ChatKind })), ...res.departments.map((d) => ({ ...d, kind: 'department' as ChatKind }))].map((x) => (
            <Pressable key={`${x.kind}${x.id}`} style={[st.row, !x.chat_id && { opacity: 0.55 }]} disabled={!x.chat_id} onPress={() => x.chat_id && onOpenChat(x.chat_id)}>
              <KindTile kind={x.kind} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={st.title} numberOfLines={1}>{x.name}</Text>
                <Text style={st.sub}>{x.chat_id ? 'Open chat' : 'You are not in this chat'}</Text>
              </View>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {res.messages.length ? (
        <Section title="MESSAGES">
          {res.messages.map((m) => (
            <Pressable key={m.id} style={st.row} onPress={() => onOpenChat(m.channel_id)}>
              <View style={st.msgIcon}>
                <Ionicons name={m.parent_id ? 'return-down-forward-outline' : 'chatbubble-outline'} size={17} color={colors.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.sub} numberOfLines={1}>
                  {m.channel_name ?? 'Chat'} · {m.sender_name ?? 'Someone'} · {when(m.created_at)}
                </Text>
                <Text style={st.snippet} numberOfLines={2}>{m.body}</Text>
              </View>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {res.files.length ? (
        <Section title="FILES">
          {res.files.map((f) => (
            <Pressable key={f.id} style={st.row} onPress={() => onOpenChat(f.channel_id)}>
              <View style={st.msgIcon}>
                <Ionicons name={f.media_kind === 'image' ? 'image-outline' : f.media_kind === 'video' ? 'videocam-outline' : 'document-text-outline'} size={17} color={colors.teal} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.title} numberOfLines={1}>{f.media_name ?? 'File'}</Text>
                <Text style={st.sub} numberOfLines={1}>
                  {f.channel_name ?? 'Chat'} · {f.sender_name ?? 'Someone'} · {when(f.created_at)}
                </Text>
              </View>
            </Pressable>
          ))}
        </Section>
      ) : null}

      {nothing ? <EmptyNote icon="search-outline" title={`Nothing found for “${query}”`} body="Search covers your chats, colleagues, messages and files you can access." /> : null}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  sec: { fontFamily: font.semibold, fontSize: 11, color: colors.muted, letterSpacing: 0.7, marginBottom: 6, marginLeft: 4 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  title: { fontFamily: font.semibold, fontSize: 14.5, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  snippet: { fontFamily: font.regular, fontSize: 13.5, color: colors.ink, marginTop: 2, lineHeight: 18 },
  msgIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  err: { fontFamily: font.regular, fontSize: 12, color: colors.danger, marginBottom: 8 },
});
