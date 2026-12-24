import React, { useEffect } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GRACE_MESSAGE, VIEW_ONLY_MESSAGE, onBlocked, useBillingState } from '../lib/billingLock';
import { colors, font } from '../theme/tokens';

/** A slim pill at the top while the organisation's plan has ended. It never covers the screen, and says nothing about money. */
export function PlanBanner() {
  const state = useBillingState();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    onBlocked(() => Alert.alert('View-only', VIEW_ONLY_MESSAGE));
    return () => onBlocked(null);
  }, []);

  if (state !== 'locked' && state !== 'grace') return null;
  const locked = state === 'locked';
  return (
    <View pointerEvents="box-none" style={[st.wrap, { top: insets.top + (Platform.OS === 'android' ? 4 : 0) }]}>
      <Pressable
        onPress={() => Alert.alert(locked ? 'View-only' : 'Plan ended', locked ? VIEW_ONLY_MESSAGE : GRACE_MESSAGE)}
        style={[st.pill, locked ? st.locked : st.grace]}
        accessibilityRole="button"
        accessibilityLabel={locked ? 'View-only. Tap to read why' : 'Plan ended. Tap to read more'}
      >
        <Text style={[st.text, locked ? st.lockedText : st.graceText]}>{locked ? 'View-only · plan ended' : 'Plan ended · view-only soon'}</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  pill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  locked: { backgroundColor: '#FDECEB', borderColor: '#F3C6C2' },
  grace: { backgroundColor: '#FBF1D3', borderColor: colors.gold },
  text: { fontFamily: font.semibold, fontSize: 12 },
  lockedText: { color: '#8A1C14' },
  graceText: { color: '#7A5800' },
});
