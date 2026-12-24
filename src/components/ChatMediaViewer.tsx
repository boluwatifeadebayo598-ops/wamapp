import React from 'react';
import { Modal, Pressable, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VideoPlayerView } from './VideoPlayerView';
import { Icon } from './Icon';
import { font } from '../theme/tokens';

export type ViewerItem = { kind: 'image' | 'video'; uri: string; caption?: string };

function ZoomableImage({ uri, width, height }: { uri: string; width: number; height: number }) {
  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const stx = useSharedValue(0);
  const sty = useSharedValue(0);

  const reset = () => {
    'worklet';
    scale.value = withTiming(1);
    saved.value = 1;
    tx.value = withTiming(0);
    ty.value = withTiming(0);
    stx.value = 0;
    sty.value = 0;
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(0.8, Math.min(5, saved.value * e.scale));
    })
    .onEnd(() => {
      if (scale.value < 1.05) reset();
      else saved.value = scale.value;
    });
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (scale.value > 1) {
        tx.value = stx.value + e.translationX;
        ty.value = sty.value + e.translationY;
      }
    })
    .onEnd(() => {
      stx.value = tx.value;
      sty.value = ty.value;
    });
  const dbl = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1.05) reset();
      else {
        scale.value = withTiming(2.5);
        saved.value = 2.5;
      }
    });
  const gesture = Gesture.Race(dbl, Gesture.Simultaneous(pinch, pan));
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, style]}>
        <Image source={{ uri }} style={{ width, height }} contentFit="contain" cachePolicy="memory-disk" />
      </Animated.View>
    </GestureDetector>
  );
}

/** Full-screen viewer: pictures zoom (pinch, double-tap, drag), videos play with controls. */
export function ChatMediaViewer({ item, onClose }: { item: ViewerItem | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  return (
    <Modal visible={!!item} transparent={false} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <StatusBar backgroundColor="#000" barStyle="light-content" />
      <GestureHandlerRootView style={styles.root}>
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          {item ? (
            item.kind === 'image' ? (
              <View style={styles.center}>
                <ZoomableImage uri={item.uri} width={width} height={height - 120} />
              </View>
            ) : (
              <View style={styles.center}>
                <VideoPlayerView uri={item.uri} autoPlay style={{ width, height: height - 160 }} />
              </View>
            )
          ) : null}
          {item?.caption ? <Text style={styles.caption}>{item.caption}</Text> : null}
          <Pressable style={styles.close} onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="close" size={22} color="#fff" />
          </Pressable>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  close: {
    position: 'absolute',
    top: 48,
    left: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: { position: 'absolute', bottom: 36, left: 20, right: 20, textAlign: 'center', color: '#fff', fontFamily: font.regular, fontSize: 14 },
});
