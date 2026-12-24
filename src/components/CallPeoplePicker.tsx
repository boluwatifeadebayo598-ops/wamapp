import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import {
  inviteToCall,
  listInvitablePeople,
  type ChatCall,
  type InvitablePerson,
  type InviteResult,
} from '../lib/calls';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  visible: boolean;
  call: ChatCall;
  onClose: () => void;
  /** Called after the server accepted the invite so the call screen can show the result. */
  onInvited: (result: InviteResult, people: InvitablePerson[]) => void;
};

const STATE_LABEL: Record<string, string> = {
  joined: 'In the call',
  ringing: 'Ringing…',
};

/** "Add people" picker for a live call. The list comes from the server (active people the caller may add). */
export function CallPeoplePicker({ visible, call, onClose, onInvited }: Props) {
  const [people, setPeople] = useState<InvitablePerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setSelected(new Set());
    setQ('');
    void listInvitablePeople(call.id).then((res) => {
      if (!alive) return;
      setPeople(res.people);
      setError(res.error ?? null);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [visible, call.id]);

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const list = qq
      ? people.filter(
          (p) =>
            p.name.toLowerCase().includes(qq) ||
            p.role.toLowerCase().includes(qq) ||
            (p.branchId ?? '').toLowerCase().includes(qq),
        )
      : people;
    return list;
  }, [q, people]);

  const toggle = (p: InvitablePerson) => {
    if (p.callState === 'joined' || p.callState === 'ringing') return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p.userId)) next.delete(p.userId);
      else next.add(p.userId);
      return next;
    });
  };

  const send = () => {
    if (!selected.size || sending) return;
    setSending(true);
    void inviteToCall(call, [...selected]).then((res) => {
      setSending(false);
      if (!res.ok) {
        setError(res.error ?? 'Could not add people.');
        return;
      }
      onInvited(res, people);
      onClose();
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Icon name="close" size={24} color={colors.ink} />
          </Pressable>
          <Text style={styles.title}>Add people to the call</Text>
          <View style={{ width: 24 }} />
        </View>
        <Text style={styles.sub}>
          They will be rung on their phones and can join this {call.kind} call. For now a {call.kind} call takes up to 10 people.
        </Text>
        <View style={styles.searchWrap}>
          <Icon name="search" size={16} color={colors.muted} />
          <TextInput
            style={styles.search}
            placeholder="Search by name, role or branch"
            placeholderTextColor={colors.muted}
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
          />
        </View>

        {loading ? <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!loading && !error && filtered.length === 0 ? (
          <Text style={styles.empty}>
            {people.length === 0
              ? 'There is nobody else you can add right now.'
              : 'No one matches your search.'}
          </Text>
        ) : null}

        <FlatList
          data={filtered}
          keyExtractor={(p) => p.userId}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const inCall = item.callState === 'joined' || item.callState === 'ringing';
            const on = selected.has(item.userId);
            return (
              <Pressable
                style={[styles.row, inCall && { opacity: 0.55 }]}
                onPress={() => toggle(item)}
                disabled={inCall}
              >
                <Avatar initials={item.initials} userId={item.userId} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.meta}>
                    {item.role}
                    {item.branchId ? ` · ${item.branchId}` : ''}
                    {inCall ? ` · ${STATE_LABEL[item.callState as string]}` : ''}
                  </Text>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Icon name="check" size={14} color="#fff" /> : null}
                </View>
              </Pressable>
            );
          }}
        />

        <Pressable
          style={[styles.cta, (!selected.size || sending) && { opacity: 0.5 }]}
          onPress={send}
          disabled={!selected.size || sending}
          accessibilityLabel="Add selected people to the call"
        >
          {sending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.ctaText}>
              {selected.size ? `Ring ${selected.size} ${selected.size === 1 ? 'person' : 'people'}` : 'Select people'}
            </Text>
          )}
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  title: { fontFamily: font.semibold, fontSize: 17, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 10 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  search: { flex: 1, paddingVertical: 12, fontFamily: font.regular, fontSize: 14, color: colors.ink },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  error: { fontFamily: font.regular, fontSize: 13, color: colors.danger, marginVertical: 8 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 24 },
  cta: {
    backgroundColor: colors.teal,
    borderRadius: radius.full,
    paddingVertical: 14,
    alignItems: 'center',
    marginVertical: 10,
  },
  ctaText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
});
