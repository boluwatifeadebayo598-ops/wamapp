import React, { ReactNode, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font, radius } from '../../theme/tokens';
import { BrandMark } from './BrandMark';
import { Enter } from './Enter';
import { LegalLinks } from '../LegalLinks';

const HERO_FULL = 292;
const HERO_COMPACT = 116;
const OVERLAP = 28;

type Props = {
  /** `hero` = big branded header (welcome); `compact` = slim header with back button (forms). */
  mode?: 'hero' | 'compact';
  onBack?: () => void;
  title?: string;
  subtitle?: string;
  /** Onboarding progress, drawn as a slim bar above the title. */
  progress?: { step: number; total: number; label?: string };
  tagline?: string;
  tagline2?: string;
  legal?: boolean;
  children: ReactNode;
  /** Replays the content entrance whenever this changes (e.g. the current step). */
  contentKey?: string;
};

/**
 * Shared frame for the whole entry experience: teal brand header with soft shapes, a rounded sheet that
 * overlaps it, safe-area aware, keyboard safe, with a smooth hero <-> compact transition.
 */
export function AuthLayout({
  mode = 'compact',
  onBack,
  title,
  subtitle,
  progress,
  tagline = 'Run your team,\nfrom anywhere.',
  tagline2 = 'Attendance, requests and team chat in one calm workspace.',
  legal = true,
  children,
  contentKey,
}: Props) {
  const insets = useSafeAreaInsets();
  const full = mode === 'hero';
  const t = useRef(new Animated.Value(full ? 1 : 0)).current;
  const float = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(t, {
      toValue: full ? 1 : 0,
      duration: 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [full, t]);

  // Slow, subtle drift of the background shapes.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 5200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 5200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  const heroHeight = t.interpolate({ inputRange: [0, 1], outputRange: [HERO_COMPACT + insets.top, HERO_FULL + insets.top] });
  const fullOpacity = t.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] });
  const compactOpacity = t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 0, 0] });
  const drift = float.interpolate({ inputRange: [0, 1], outputRange: [-8, 8] });
  const drift2 = float.interpolate({ inputRange: [0, 1], outputRange: [6, -6] });

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.bounceBg} pointerEvents="none" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <Animated.View style={[styles.hero, { height: heroHeight, paddingTop: insets.top }]}>
            {/* soft shapes */}
            <Animated.View style={[styles.shapeA, { transform: [{ translateY: drift }] }]} />
            <Animated.View style={[styles.shapeB, { transform: [{ translateY: drift2 }] }]} />
            <View style={styles.ring} />
            <View style={styles.shapeGold} />
            <Animated.View style={[styles.dot, { opacity: fullOpacity }]} />

            {/* full hero content */}
            <Animated.View
              style={[styles.heroFull, { top: insets.top, opacity: fullOpacity }]}
              pointerEvents={full ? 'auto' : 'none'}
            >
              <View style={styles.brandRow}>
                <BrandMark size={48} />
                <Text style={styles.wordmark}>Wamapp</Text>
              </View>
              <Text style={styles.tagline}>{tagline}</Text>
              <Text style={styles.tagline2}>{tagline2}</Text>
            </Animated.View>

            {full && onBack ? (
              <Pressable
                onPress={onBack}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={({ pressed }) => [
                  styles.backBtn,
                  { position: 'absolute', left: 18, top: insets.top + 8 },
                  pressed && { backgroundColor: 'rgba(255,255,255,0.28)' },
                ]}
              >
                <Ionicons name="arrow-back" size={22} color={colors.white} />
              </Pressable>
            ) : null}

            {/* compact hero content */}
            <Animated.View
              style={[styles.heroCompact, { top: insets.top, opacity: compactOpacity }]}
              pointerEvents={full ? 'none' : 'auto'}
            >
              {onBack ? (
                <Pressable
                  onPress={onBack}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  style={({ pressed }) => [styles.backBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.28)' }]}
                >
                  <Ionicons name="arrow-back" size={22} color={colors.white} />
                </Pressable>
              ) : (
                <View style={{ width: 42 }} />
              )}
              <View style={styles.brandRowSmall}>
                <BrandMark size={34} />
                <Text style={styles.wordmarkSmall}>Wamapp</Text>
              </View>
            </Animated.View>
          </Animated.View>

          <View style={styles.sheet}>
            <Enter key={contentKey ?? 'content'} distance={12} duration={340}>
              {progress ? (
                <View style={styles.progressWrap}>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${Math.max(0, Math.min(1, progress.step / progress.total)) * 100}%` },
                      ]}
                    />
                  </View>
                  <Text style={styles.progressText}>
                    {progress.label ? `${progress.label} · ` : ''}Step {progress.step} of {progress.total}
                  </Text>
                </View>
              ) : null}
              {title ? <Text style={styles.title}>{title}</Text> : null}
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
              <View style={{ gap: 16, marginTop: title || subtitle ? 22 : 0 }}>{children}</View>
            </Enter>
            <View style={{ flex: 1 }} />
            {legal ? (
              <View style={{ paddingBottom: Math.max(insets.bottom, 12) + 8, paddingTop: 12 }}>
                <LegalLinks prefix="By continuing you agree to the" />
              </View>
            ) : (
              <View style={{ height: Math.max(insets.bottom, 12) + 16 }} />
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  bounceBg: { position: 'absolute', top: 0, left: 0, right: 0, height: 420, backgroundColor: colors.tealDark },
  hero: { backgroundColor: colors.tealDark, overflow: 'hidden' },
  shapeA: {
    position: 'absolute',
    right: -110,
    top: -120,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: 'rgba(30,140,121,0.38)',
  },
  shapeB: {
    position: 'absolute',
    left: -100,
    bottom: -70,
    width: 250,
    height: 250,
    borderRadius: 125,
    backgroundColor: 'rgba(15,107,92,0.75)',
  },
  ring: {
    position: 'absolute',
    right: 30,
    top: 70,
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  shapeGold: {
    position: 'absolute',
    right: -20,
    bottom: 10,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(196,163,90,0.16)',
  },
  dot: {
    position: 'absolute',
    right: 64,
    top: 58,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.gold,
  },
  heroFull: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: OVERLAP + 14,
    justifyContent: 'flex-end',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 22 },
  wordmark: { fontFamily: font.bold, fontSize: 21, color: colors.white, letterSpacing: -0.3 },
  tagline: {
    fontFamily: font.bold,
    fontSize: 33,
    lineHeight: 39,
    letterSpacing: -0.9,
    color: colors.white,
  },
  tagline2: {
    fontFamily: font.regular,
    fontSize: 14.5,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.74)',
    marginTop: 10,
    maxWidth: 320,
  },
  heroCompact: {
    position: 'absolute',
    left: 18,
    right: 22,
    height: HERO_COMPACT - OVERLAP,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  brandRowSmall: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wordmarkSmall: { fontFamily: font.bold, fontSize: 17, color: colors.white, letterSpacing: -0.2 },
  sheet: {
    flexGrow: 1,
    marginTop: -OVERLAP,
    backgroundColor: colors.bg,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 22,
    paddingTop: 28,
  },
  title: { fontFamily: font.bold, fontSize: 27, lineHeight: 33, letterSpacing: -0.7, color: colors.ink },
  subtitle: { fontFamily: font.regular, fontSize: 14.5, lineHeight: 21, color: colors.muted, marginTop: 8 },
  progressWrap: { marginBottom: 18, gap: 8 },
  progressTrack: { height: 5, borderRadius: radius.full, backgroundColor: colors.line, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.teal },
  progressText: {
    fontFamily: font.medium,
    fontSize: 11.5,
    letterSpacing: 0.5,
    color: colors.muted,
    textTransform: 'uppercase',
  },
});
