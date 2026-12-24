import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from './Icon';
import { useNeedsCeo } from '../lib/orgSetup';
import { roleTitle } from '../lib/orgTermsStore';
import { pushFromHome } from '../utils/navOrigin';
import { colors, font, radius, layout } from '../theme/tokens';

/**
 * HR Home: shown only to the Admin who set the organisation up while it still has no CEO.
 * Tapping it opens the invite form with the CEO role selected.
 */
export function InviteCeoCard() {
  const router = useRouter();
  const { needsCeo } = useNeedsCeo();
  if (!needsCeo) return null;
  const title = roleTitle('ceo') ?? 'CEO';
  return (
    <Pressable
      onPress={() => pushFromHome(router, '/(hr)/people/activation', { role: 'ceo' })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
      accessibilityRole="button"
      accessibilityLabel={`Invite your ${title}`}
    >
      <View style={styles.icon}>
        <Icon name="user" size={22} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Invite your {title}</Text>
        <Text style={styles.sub}>Your organisation has no {title} yet. Send them an invite so they can take over.</Text>
      </View>
      <Icon name="chevron" size={20} color="#fff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.teal,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: layout.cardGap,
  },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.bold, fontSize: 15, color: '#fff' },
  sub: { fontFamily: font.regular, fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2, lineHeight: 17 },
});
