import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../Icon';
import { colors, font, radius } from '../../theme/tokens';

/** Parsed call-history system message (written server-side by 074_call_history_messages.sql). */
export type CallHistory = {
  kind: 'voice' | 'video';
  outcome: 'missed' | 'declined' | 'answered';
  group: boolean;
  duration?: string;
};

const RE = /^(?:(Missed|Declined) )?(group )?(voice|video) call(?: · (\d+:\d{2}(?::\d{2})?))?$/i;

export function parseCallHistory(text: string | undefined | null): CallHistory | null {
  if (!text) return null;
  const m = RE.exec(text.trim());
  if (!m) return null;
  const lead = (m[1] ?? '').toLowerCase();
  if (!lead && !m[4]) return null;
  return {
    kind: m[3].toLowerCase() === 'video' ? 'video' : 'voice',
    outcome: lead === 'missed' ? 'missed' : lead === 'declined' ? 'declined' : 'answered',
    group: !!m[2],
    duration: m[4],
  };
}

export function callHistoryLabel(h: CallHistory, fromMe: boolean): string {
  const noun = `${h.group ? 'group ' : ''}${h.kind} call`;
  const Noun = noun.charAt(0).toUpperCase() + noun.slice(1);
  if (h.group) return h.outcome === 'answered' ? `${Noun} · ${h.duration}` : `${Noun} · No one joined`;
  if (h.outcome === 'answered') return `${fromMe ? 'Outgoing' : 'Incoming'} ${noun} · ${h.duration}`;
  if (h.outcome === 'declined') return fromMe ? `${Noun} · Declined` : `Declined ${noun}`;
  return fromMe ? `${Noun} · No answer` : `Missed ${noun}`;
}

/** Compact centered call row. Tap = call back (same kind). */
export function CallHistoryRow({
  history,
  fromMe,
  at,
  onCallBack,
}: {
  history: CallHistory;
  fromMe: boolean;
  at?: string;
  onCallBack?: (kind: 'voice' | 'video') => void;
}) {
  const missed = !fromMe && history.outcome !== 'answered';
  const label = callHistoryLabel(history, fromMe);
  return (
    <View style={styles.wrap}>
      <Pressable
        style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]}
        onPress={onCallBack ? () => onCallBack(history.kind) : undefined}
        disabled={!onCallBack}
        accessibilityRole="button"
        accessibilityLabel={`${label}${onCallBack ? '. Tap to call back' : ''}`}
      >
        <View style={[styles.icon, missed && styles.iconMissed]}>
          <Icon name={history.kind === 'video' ? 'videocam' : 'phone'} size={14} color={missed ? '#fff' : colors.teal} />
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text style={[styles.label, missed && styles.labelMissed]} numberOfLines={1}>
            {label}
          </Text>
          {at ? (
            <Text style={styles.at}>
              {at}
              {onCallBack ? ' · Tap to call back' : ''}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 16, paddingVertical: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingVertical: 7,
    paddingLeft: 8,
    paddingRight: 16,
    maxWidth: '90%',
  },
  icon: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tealMist },
  iconMissed: { backgroundColor: colors.danger },
  label: { fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  labelMissed: { color: colors.danger },
  at: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 1 },
});
