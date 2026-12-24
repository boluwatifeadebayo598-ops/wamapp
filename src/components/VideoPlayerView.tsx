import React, { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, font } from '../theme/tokens';

type VideoModule = {
  useVideoPlayer: (source: { uri: string } | string, setup?: (player: { play: () => void; loop: boolean }) => void) => unknown;
  VideoView: React.ComponentType<{
    player: unknown;
    style?: StyleProp<ViewStyle>;
    nativeControls?: boolean;
    contentFit?: 'contain' | 'cover' | 'fill';
    allowsFullscreen?: boolean;
  }>;
};

/** expo-video is loaded lazily: if the native module is missing in this build the chat still works (opens the system player). */
function loadVideo(): VideoModule | null {
  try {
    return require('expo-video') as VideoModule;
  } catch {
    return null;
  }
}

function Inner({ mod, uri, autoPlay, style }: { mod: VideoModule; uri: string; autoPlay?: boolean; style?: StyleProp<ViewStyle> }) {
  const player = mod.useVideoPlayer({ uri }, (p) => {
    p.loop = false;
    if (autoPlay) p.play();
  });
  const View_ = mod.VideoView;
  return <View_ player={player} style={style} nativeControls contentFit="contain" allowsFullscreen />;
}

export function VideoPlayerView({ uri, autoPlay, style }: { uri: string; autoPlay?: boolean; style?: StyleProp<ViewStyle> }) {
  const mod = useMemo(loadVideo, []);
  if (!mod) {
    return (
      <View style={[styles.fallback, style]}>
        <Text style={styles.fallbackText}>This build cannot play video inside the app.</Text>
        <Pressable style={styles.fallbackBtn} onPress={() => void Linking.openURL(uri)}>
          <Text style={styles.fallbackBtnText}>Open in player</Text>
        </Pressable>
      </View>
    );
  }
  return <Inner mod={mod} uri={uri} autoPlay={autoPlay} style={style} />;
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#000', padding: 20 },
  fallbackText: { color: '#fff', fontFamily: font.regular, fontSize: 14, textAlign: 'center' },
  fallbackBtn: { backgroundColor: colors.teal, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 10 },
  fallbackBtnText: { color: '#fff', fontFamily: font.semibold, fontSize: 14 },
});
