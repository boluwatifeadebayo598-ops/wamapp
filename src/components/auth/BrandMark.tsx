import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, font } from '../../theme/tokens';

type Props = {
  size?: number;
  /** `light` = white tile (for dark hero); `teal` = teal tile (for light backgrounds). */
  tone?: 'light' | 'teal';
};

/** The Wamapp mark: a rounded tile, a W and a small gold dot. Drawn in code so it is crisp at any size. */
export function BrandMark({ size = 56, tone = 'light' }: Props) {
  const light = tone === 'light';
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Wamapp"
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
          backgroundColor: light ? colors.white : colors.teal,
        },
        light && styles.glow,
      ]}
    >
      <Text
        allowFontScaling={false}
        style={{
          fontFamily: font.bold,
          fontSize: size * 0.54,
          lineHeight: size * 0.62,
          color: light ? colors.teal : colors.white,
          marginTop: -size * 0.08,
          includeFontPadding: false,
        }}
      >
        W
      </Text>
      <View
        style={{
          position: 'absolute',
          bottom: size * 0.15,
          width: size * 0.12,
          height: size * 0.12,
          borderRadius: size * 0.06,
          backgroundColor: colors.gold,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center' },
  glow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 8,
  },
});
