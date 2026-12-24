import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from './ui';
import { blockUser, REPORT_REASONS, reportContent, unblockUser, type ReportReason } from '../../lib/blocks';
import { colors, font, radius } from '../../theme/tokens';

export type ReportTarget = { userId?: string | null; messageId?: string | null; channelId?: string | null; name?: string | null };

/** "Report" sheet: pick a reason (Spam, Harassment, Inappropriate, Other) + an optional note. HR/Admin and the CEO are notified. */
export function ReportSheet({ target, onClose, onBlocked }: { target: ReportTarget | null; onClose: () => void; onBlocked?: (userId: string) => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (target) {
      setReason(null);
      setNote('');
      setBusy(false);
    }
  }, [target]);

  const send = async () => {
    if (!target || !reason || busy) return;
    setBusy(true);
    const res = await reportContent({ userId: target.userId, messageId: target.messageId, channelId: target.channelId, reason, note });
    setBusy(false);
    if (!res.ok) {
      Alert.alert('Report not sent', res.error ?? 'Try again.');
      return;
    }
    const who = target.userId;
    onClose();
    Alert.alert('Report sent', 'Thank you. HR/Admin has been told and will review it. You can also block this person so you no longer see their messages.', [
      { text: 'Done', style: 'cancel' },
      ...(who ? [{ text: 'Block user', style: 'destructive' as const, onPress: () => confirmBlock(who, target.name, onBlocked) }] : []),
    ]);
  };

  return (
    <Sheet visible={!!target} onClose={onClose} title={target?.messageId ? 'Report message' : 'Report user'} keyboard>
      <Text style={st.hint}>Why are you reporting {target?.name ? target.name : 'this'}? Reports go to HR/Admin and your CEO.</Text>
      {REPORT_REASONS.map((r) => {
        const on = reason === r.key;
        return (
          <Pressable key={r.key} onPress={() => setReason(r.key)} style={[st.row, on && st.rowOn]} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={r.label}>
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? colors.teal : colors.muted} />
            <View style={{ flex: 1 }}>
              <Text style={st.label}>{r.label}</Text>
              <Text style={st.sub}>{r.sub}</Text>
            </View>
          </Pressable>
        );
      })}
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Add a note (optional)"
        placeholderTextColor={colors.muted}
        multiline
        maxLength={1000}
        style={st.input}
      />
      <Pressable onPress={() => void send()} disabled={!reason || busy} style={[st.send, (!reason || busy) && { opacity: 0.45 }]} accessibilityRole="button" accessibilityLabel="Send report">
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={st.sendText}>Send report</Text>}
      </Pressable>
    </Sheet>
  );
}

/** Confirmation, then block. Hides the person's messages and chat previews for me, and stops direct messages both ways. */
export function confirmBlock(userId: string, name?: string | null, done?: (userId: string) => void): void {
  const who = name?.trim() || 'this person';
  Alert.alert(
    `Block ${who}?`,
    `You will no longer see ${who}'s messages in channels or direct chats, and neither of you can send direct messages to the other. You can unblock from Profile → Blocked users.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Block',
        style: 'destructive',
        onPress: () => {
          void blockUser(userId).then((r) => {
            if (!r.ok) Alert.alert('Could not block', r.error ?? 'Try again.');
            else done?.(userId);
          });
        },
      },
    ],
  );
}

export function confirmUnblock(userId: string, name?: string | null, done?: (userId: string) => void): void {
  const who = name?.trim() || 'this person';
  Alert.alert(`Unblock ${who}?`, `You will see ${who}'s messages again and can message each other.`, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Unblock',
      onPress: () => {
        void unblockUser(userId).then((r) => {
          if (!r.ok) Alert.alert('Could not unblock', r.error ?? 'Try again.');
          else done?.(userId);
        });
      },
    },
  ]);
}

const st = StyleSheet.create({
  hint: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 10, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 10, borderRadius: radius.md },
  rowOn: { backgroundColor: colors.tealMist },
  label: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  input: { marginTop: 8, minHeight: 64, maxHeight: 120, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontFamily: font.regular, fontSize: 14, color: colors.ink, textAlignVertical: 'top' },
  send: { marginTop: 12, height: 48, borderRadius: radius.md, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
});
