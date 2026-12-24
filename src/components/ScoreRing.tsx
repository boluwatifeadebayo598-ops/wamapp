import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, font } from '../theme/tokens';

const SEGMENTS = 60;

/**
 * Score gauge drawn with plain Views (no SVG dependency): 60 small bars around a circle, filled up to the score.
 * Works the same in Expo Go and in a build.
 */
export function ScoreRing({
  score,
  size = 132,
  color = colors.teal,
  caption,
}: {
  /** 0–100, or null for "no data yet". */
  score: number | null;
  size?: number;
  color?: string;
  caption?: string;
}) {
  const filled = score == null ? 0 : Math.round((score / 100) * SEGMENTS);
  const bar = Math.max(6, Math.round(size * 0.1));
  const radius = size / 2 - bar / 2;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={score == null ? 'No score yet' : `Standing score ${score} out of 100`}>
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <View
          key={i}
          style={[
            styles.seg,
            {
              width: 3,
              height: bar,
              left: size / 2 - 1.5,
              top: size / 2 - bar / 2,
              backgroundColor: i < filled ? color : colors.line,
              transform: [{ rotate: `${(i * 360) / SEGMENTS}deg` }, { translateY: -radius }],
            },
          ]}
        />
      ))}
      <View style={styles.center} pointerEvents="none">
        <Text style={[styles.score, { color: score == null ? colors.muted : colors.ink }]}>{score == null ? '–' : score}</Text>
        <Text style={styles.caption}>{caption ?? (score == null ? 'no score yet' : 'out of 100')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  seg: { position: 'absolute', borderRadius: 2 },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  score: { fontFamily: font.bold, fontSize: 36, letterSpacing: -1 },
  caption: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 0 },
});
