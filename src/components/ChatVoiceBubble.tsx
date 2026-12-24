import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { cycleVoiceRate, seekVoice, toggleVoice, useVoiceNote } from '../lib/voicePlayer';
import { formatClock } from '../utils/voice';
import { colors, font } from '../theme/tokens';
import { Icon } from './Icon';

const BARS = 28;

type Props = {
  /** Message id: identifies this note to the shared player. */
  id: string;
  uri: string;
  fromMe: boolean;
  fromName?: string;
  /** Tap on the sender name opens their brief profile. */
  onPressSender?: () => void;
  at: string;
  readAt?: string | null;
  /** Recorded length (from the file name); the player's own duration wins once loaded. */
  durationMs?: number;
};

/** Stable pseudo-waveform heights derived from the url so each note looks distinct. */
function waveform(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < BARS; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    out.push(0.25 + ((h >>> 0) % 100) / 100 * 0.75);
  }
  return out;
}

/** WhatsApp-style voice-note bubble: play/pause, waveform progress, duration, speed, time + ticks. One shared player. */
export const ChatVoiceBubble = React.memo(function ChatVoiceBubble({ id, uri, fromMe, fromName, at, readAt, durationMs, onPressSender }: Props) {
  const note = useVoiceNote(id);
  const [barsW, setBarsW] = useState(0);
  const bars = React.useMemo(() => waveform(id), [id]);

  const knownSec = (durationMs ?? 0) / 1000;
  const totalSec = note.duration > 0 ? note.duration : knownSec;
  const cur = note.position || 0;
  const progress = totalSec > 0 ? Math.min(1, cur / totalSec) : 0;
  const playing = note.phase === 'playing';
  const loading = note.phase === 'loading';
  const failed = note.phase === 'error';

  const toggle = () => {
    if (failed) Alert.alert('Voice message', note.error ?? 'Could not play this voice note.');
    void toggleVoice(id, uri, knownSec || undefined);
  };

  const cycleSpeed = () => cycleVoiceRate();

  const seek = (x: number) => {
    if (barsW <= 0) return;
    seekVoice(id, x / barsW);
  };

  const on = fromMe ? '#fff' : colors.teal;
  const off = fromMe ? 'rgba(255,255,255,0.4)' : colors.line;
  const metaColor = fromMe ? 'rgba(255,255,255,0.75)' : colors.muted;

  return (
    <View style={[styles.bubble, fromMe ? styles.me : styles.them]}>
      {!fromMe && fromName ? (
        onPressSender ? (
          <Pressable onPress={onPressSender} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Open ${fromName}'s profile`}>
            <Text style={styles.from}>{fromName}</Text>
          </Pressable>
        ) : (
          <Text style={styles.from}>{fromName}</Text>
        )
      ) : null}
      <View style={styles.row}>
        <Pressable
          onPress={toggle}
          style={[styles.play, { backgroundColor: fromMe ? 'rgba(255,255,255,0.22)' : colors.soft }]}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause voice message' : 'Play voice message'}
        >
          {loading ? (
            <ActivityIndicator size="small" color={on} />
          ) : (
            <Text style={[styles.playGlyph, { color: failed ? colors.danger : on }]}>{failed ? '!' : playing ? '❚❚' : '▶'}</Text>
          )}
        </Pressable>
        <View style={{ flex: 1 }}>
          <Pressable
            onPress={(e) => seek(e.nativeEvent.locationX)}
            onLayout={(e: LayoutChangeEvent) => setBarsW(e.nativeEvent.layout.width)}
            style={styles.bars}
            accessibilityLabel="Seek"
          >
            {bars.map((h, i) => (
              <View
                key={i}
                style={[
                  styles.bar,
                  { height: 4 + h * 20, backgroundColor: i / BARS < progress ? on : off },
                ]}
              />
            ))}
          </Pressable>
          <View style={styles.meta}>
            <Text style={[styles.dur, { color: failed ? colors.danger : metaColor }]}>
              {failed ? 'Tap to retry' : formatClock((playing || cur > 0 ? cur : totalSec) * 1000)}
            </Text>
            <View style={{ flex: 1 }} />
            <Pressable onPress={cycleSpeed} hitSlop={8} style={styles.speed}>
              <Text style={[styles.speedText, { color: metaColor }]}>{note.rate}x</Text>
            </Pressable>
            <Text style={[styles.at, { color: metaColor }]}>{at}</Text>
            {fromMe ? (
              <Text
                style={[styles.ticks, { color: readAt ? '#7DD3FC' : 'rgba(255,255,255,0.65)' }]}
                accessibilityLabel={readAt ? 'Read' : 'Sent'}
              >
                {readAt ? '✓✓' : '✓'}
              </Text>
            ) : null}
          </View>
        </View>
        <Icon name="mic" size={16} color={metaColor} />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  bubble: {
    width: '74%',
    borderRadius: 16,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  me: { alignSelf: 'flex-end', backgroundColor: colors.teal },
  them: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  from: { fontFamily: font.semibold, fontSize: 11, color: colors.teal, marginBottom: 4, marginLeft: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  play: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  playGlyph: { fontSize: 14 },
  bars: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 28 },
  bar: { width: 3, borderRadius: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  dur: { fontFamily: font.regular, fontSize: 11 },
  speed: { paddingHorizontal: 4 },
  speedText: { fontFamily: font.semibold, fontSize: 10 },
  at: { fontFamily: font.regular, fontSize: 10 },
  ticks: { fontFamily: font.semibold, fontSize: 11, letterSpacing: -0.5 },
});
