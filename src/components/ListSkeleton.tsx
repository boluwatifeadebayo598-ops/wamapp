import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { colors, radius } from '../theme/tokens';

/** Grey placeholder rows. Shown only the very first time a list is opened (nothing cached yet). */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  const o = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(o, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [o]);
  return (
    <Animated.View style={{ opacity: o, marginTop: 12 }} accessibilityLabel="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={styles.row}>
          <View style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <View style={[styles.line, { width: '60%' }]} />
            <View style={[styles.line, { width: '85%', height: 10, marginTop: 8 }]} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.line },
  line: { height: 14, borderRadius: radius.sm, backgroundColor: colors.line },
});
