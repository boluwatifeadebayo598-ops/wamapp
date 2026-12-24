import React, { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { avatarSrc, useAvatarPath } from '../lib/avatarStore';
import { colors, font } from '../theme/tokens';

const PALETTE = [
  colors.teal,
  '#9B1C1C',
  '#B45309',
  '#1D4ED8',
  '#7C3AED',
  '#0F766E',
  '#BE185D',
  '#0369A1',
];

function colorFor(initials: string) {
  let h = 0;
  for (let i = 0; i < initials.length; i++) h = (h + initials.charCodeAt(i) * (i + 1)) % PALETTE.length;
  return PALETTE[h];
}

type Props = {
  initials: string;
  size?: number;
  onPress?: () => void;
  dark?: boolean;
  color?: string;
  /** Person this avatar shows: the picture is looked up (and cached) by id when none is passed in `uri`. */
  userId?: string | null;
  /** profiles.avatar_url from the list that rendered this row (storage path or URL). null = no picture. */
  uri?: string | null;
};

export function Avatar({ initials, size = 40, onPress, dark, color, userId, uri }: Props) {
  const path = useAvatarPath(userId, uri);
  const src = avatarSrc(path);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const bg = color || (dark ? colors.tealDark : colorFor(initials));
  const inner = (
    <View
      style={[
        styles.av,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          overflow: 'hidden',
        },
      ]}
    >
      <Text style={[styles.text, { fontSize: size * 0.34 }]}>{initials}</Text>
      {src && !failed ? (
        <Image
          source={{ uri: src }}
          style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={src}
          transition={120}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  );
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8}>
        {inner}
      </Pressable>
    );
  }
  return inner;
}

const styles = StyleSheet.create({
  av: { alignItems: 'center', justifyContent: 'center' },
  text: {
    color: colors.white,
    fontFamily: font.bold,
    letterSpacing: 0.3,
  },
});
