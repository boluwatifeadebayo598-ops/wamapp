import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useVoiceRecorder, type VoiceResult } from '../hooks/useVoiceRecorder';
import { formatClock } from '../utils/voice';
import { colors, font, radius } from '../theme/tokens';
import { Icon } from './Icon';

const CANCEL_DX = -90;
const LOCK_DY = -70;

type Props = {
  onRecorded: (v: VoiceResult) => void;
  disabled?: boolean;
  /** Called when recording starts/stops so the composer can hide the text input. */
  onActiveChange?: (active: boolean) => void;
};

/**
 * Mic button (hold to record, slide left to cancel, slide up to lock) plus the recording strip.
 * Renders the strip as an absolutely-positioned overlay over the composer row.
 */
export function VoiceRecorderBar({ onRecorded, disabled, onActiveChange }: Props) {
  const { phase, elapsedMs, begin, end, send, cancel } = useVoiceRecorder(onRecorded);
  const [hintCancel, setHintCancel] = useState(false);
  const [hintLock, setHintLock] = useState(false);
  const dxRef = useRef(0);
  const dyRef = useRef(0);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const pulse = useRef(new Animated.Value(1)).current;
  const active = phase !== 'idle';

  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);

  useEffect(() => {
    if (!active) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.25, duration: 600, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  // Latest handlers for the (stable) PanResponder
  const handlers = useRef({ begin, end });
  handlers.current = { begin, end };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dxRef.current = 0;
        dyRef.current = 0;
        setHintCancel(false);
        setHintLock(false);
        void handlers.current.begin();
      },
      onPanResponderMove: (_e, g) => {
        dxRef.current = g.dx;
        dyRef.current = g.dy;
        setHintCancel(g.dx < CANCEL_DX);
        setHintLock(g.dy < LOCK_DY && g.dx >= CANCEL_DX);
      },
      onPanResponderRelease: () => {
        const how = dxRef.current < CANCEL_DX ? 'cancel' : dyRef.current < LOCK_DY ? 'lock' : 'send';
        setHintCancel(false);
        setHintLock(false);
        handlers.current.end(how);
      },
      onPanResponderTerminate: () => {
        setHintCancel(false);
        setHintLock(false);
        handlers.current.end('cancel');
      },
    }),
  ).current;

  return (
    <>
      {active ? (
        <View style={styles.strip} pointerEvents="box-none">
          {phase === 'locked' ? (
            <Pressable onPress={cancel} hitSlop={8} style={styles.trash} accessibilityLabel="Discard recording">
              <Icon name="trash" size={20} color={colors.danger} />
            </Pressable>
          ) : null}
          <Animated.View style={[styles.dot, { opacity: pulse }]} />
          <Text style={styles.timer}>{formatClock(elapsedMs)}</Text>
          <Text style={[styles.slide, hintCancel && { color: colors.danger }]} numberOfLines={1}>
            {phase === 'locked'
              ? 'Recording…'
              : hintCancel
                ? 'Release to cancel'
                : hintLock
                  ? 'Release to lock'
                  : '‹ Slide to cancel   ↑ lock'}
          </Text>
        </View>
      ) : null}
      {phase === 'locked' ? (
        <Pressable onPress={send} style={styles.mic} accessibilityLabel="Send voice message">
          <Icon name="send" size={18} color="#fff" />
        </Pressable>
      ) : (
        <View
          {...pan.panHandlers}
          style={[styles.mic, active && styles.micActive, disabled && { opacity: 0.55 }]}
          accessibilityRole="button"
          accessibilityLabel="Hold to record a voice message"
        >
          <Icon name="mic" size={active ? 24 : 18} color="#fff" />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  strip: {
    position: 'absolute',
    left: 0,
    right: 52,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: colors.bg,
    borderRadius: radius.full,
  },
  trash: { marginRight: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  timer: { fontFamily: font.semibold, fontSize: 15, color: colors.ink, minWidth: 40 },
  slide: { flex: 1, fontFamily: font.regular, fontSize: 13, color: colors.muted },
  mic: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micActive: { transform: [{ scale: 1.35 }], backgroundColor: colors.tealDark },
});
