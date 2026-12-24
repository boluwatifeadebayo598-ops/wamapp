import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { resolveDmChannel, useOpenDm } from '../lib/openDm';
import { sendMessage } from '../lib/chat';
import { formatDay } from '../lib/orgTime';
import { format12, minutesLabel, workLogMessage, workLogReference } from '../lib/workLogTime';
import type { WorkLogEntry } from '../lib/workLog';
import { colors, font, radius, shadow } from '../theme/tokens';

type Props = {
  entry: WorkLogEntry | null;
  /** The role's chats base route, e.g. "/(ceo)/chats". */
  chatsBase: string;
  onClose: () => void;
};

type Phase = 'write' | 'sending' | 'sent';

/** A manager asks about one work log entry: the message goes to that person's DM, starting with a short reference to the entry. */
export function WorkLogMessageSheet({ entry, chatsBase, onClose }: Props) {
  const openDm = useOpenDm(chatsBase);
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('write');
  const [error, setError] = useState<string | null>(null);
  const [sentText, setSentText] = useState('');

  useEffect(() => {
    if (entry) {
      setText('');
      setPhase('write');
      setError(null);
    }
  }, [entry?.id]);

  if (!entry) return null;
  const name = entry.authorName ?? 'this person';
  const first = name.split(' ')[0];

  const send = async () => {
    const body = text.trim();
    if (!body || phase === 'sending') return;
    setPhase('sending');
    setError(null);
    const dm = await resolveDmChannel(entry.userId);
    if (!dm.ok || !dm.id) {
      setPhase('write');
      setError(dm.error ?? 'Could not open a chat with this person.');
      return;
    }
    const ref = workLogReference({
      dayLabel: formatDay(entry.workDate),
      startTime: entry.startTime,
      endTime: entry.endTime,
      minutes: entry.minutes,
      description: entry.description,
    });
    const res = await sendMessage(dm.id, workLogMessage(ref, body));
    if (!res.ok) {
      setPhase('write');
      setError(res.error ?? 'The message was not sent. Try again.');
      return;
    }
    setSentText(body);
    setPhase('sent');
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          {phase === 'sent' ? (
            <View style={styles.sentWrap}>
              <View style={styles.sentRing}>
                <View style={styles.sentIcon}>
                  <Icon name="check" size={30} color="#fff" />
                </View>
              </View>
              <Text style={styles.sentTitle}>Sent to {first}</Text>
              <Text style={styles.sentSub}>Your message is in your chat with {first}, with this entry quoted at the top.</Text>

              <View style={styles.sentCard}>
                <View style={styles.sentCardHead}>
                  <Avatar initials={entry.authorInitials ?? '?'} userId={entry.userId} size={28} />
                  <Text style={styles.sentCardName} numberOfLines={1}>
                    {name}
                  </Text>
                </View>
                <View style={styles.quote}>
                  <View style={styles.quoteBar} />
                  <Text style={styles.quoteBody} numberOfLines={2}>
                    {entry.description}
                  </Text>
                </View>
                <Text style={styles.sentBody} numberOfLines={4}>
                  {sentText}
                </Text>
              </View>

              <Pressable
                style={({ pressed }) => [styles.primary, styles.full, pressed && { opacity: 0.9 }]}
                onPress={() => {
                  onClose();
                  openDm(entry.userId, { name });
                }}
                accessibilityRole="button"
                accessibilityLabel={`Open chat with ${first}`}
              >
                <Icon name="chat" size={18} color="#fff" />
                <Text style={styles.primaryText}>Open chat</Text>
              </Pressable>
              <Pressable style={({ pressed }) => [styles.secondary, styles.full, pressed && { opacity: 0.85 }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Done">
                <Text style={styles.secondaryText}>Done</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.titleRow}>
                <Avatar initials={entry.authorInitials ?? '?'} userId={entry.userId} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>Message {first}</Text>
                  <Text style={styles.sub}>About their work log entry</Text>
                </View>
                <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
                  <Icon name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>

              <View style={styles.quote}>
                <View style={styles.quoteBar} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.quoteHead}>
                    {formatDay(entry.workDate)}
                    {entry.startTime && entry.endTime ? ` · ${format12(entry.startTime)} to ${format12(entry.endTime)}` : ''}
                    {entry.minutes ? ` · ${minutesLabel(entry.minutes)}` : ''}
                  </Text>
                  <Text style={styles.quoteBody} numberOfLines={4}>
                    {entry.description}
                  </Text>
                </View>
              </View>

              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={`Ask ${first} a question or give feedback`}
                placeholderTextColor={colors.muted}
                multiline
                autoFocus
                style={styles.input}
                accessibilityLabel="Your message"
                textAlignVertical="top"
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                onPress={() => void send()}
                disabled={!text.trim() || phase === 'sending'}
                style={({ pressed }) => [styles.primary, (!text.trim() || phase === 'sending') && { opacity: 0.45 }, pressed && { opacity: 0.9 }]}
                accessibilityRole="button"
                accessibilityLabel="Send message"
              >
                <Icon name="send" size={16} color="#fff" />
                <Text style={styles.primaryText}>{phase === 'sending' ? 'Sending…' : 'Send message'}</Text>
              </Pressable>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(15,23,22,0.45)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
    ...shadow.card,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  title: { fontFamily: font.bold, fontSize: 18, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.segTrack, alignItems: 'center', justifyContent: 'center' },
  quote: { flexDirection: 'row', gap: 10, backgroundColor: colors.soft, borderRadius: radius.md, padding: 12, marginBottom: 12 },
  quoteBar: { width: 4, borderRadius: 2, backgroundColor: colors.teal },
  quoteHead: { fontFamily: font.semibold, fontSize: 12, color: colors.teal, marginBottom: 4 },
  quoteBody: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.ink },
  input: {
    minHeight: 96,
    maxHeight: 160,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  error: { fontFamily: font.regular, fontSize: 12, color: colors.danger, marginTop: 8 },
  primary: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.teal,
    borderRadius: radius.lg,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  primaryText: { fontFamily: font.bold, fontSize: 16, color: '#fff' },
  ghost: { alignItems: 'center', paddingVertical: 14 },
  ghostText: { fontFamily: font.semibold, fontSize: 15, color: colors.muted },
  sentWrap: { alignItems: 'stretch', paddingBottom: 4 },
  sentRing: { alignSelf: 'center', width: 88, height: 88, borderRadius: 44, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center', marginTop: 6, marginBottom: 14 },
  sentIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  sentTitle: { fontFamily: font.bold, fontSize: 22, color: colors.ink, textAlign: 'center' },
  sentSub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center', marginTop: 6, marginBottom: 16, paddingHorizontal: 12 },
  sentCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10, marginBottom: 6 },
  sentCardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sentCardName: { fontFamily: font.semibold, fontSize: 14, color: colors.ink, flex: 1 },
  sentBody: { fontFamily: font.medium, fontSize: 15, lineHeight: 21, color: colors.ink },
  full: { alignSelf: 'stretch' },
  secondary: { height: 52, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  secondaryText: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
});
