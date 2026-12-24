import React from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { LEGAL_CONTACT } from '../data/legal';
import { colors, font, radius } from '../theme/tokens';

type IonName = React.ComponentProps<typeof Ionicons>['name'];

function mail(subject: string, body = ''): void {
  const url = `mailto:${LEGAL_CONTACT}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
  Linking.openURL(url).catch(() => Alert.alert('Support', `No email app is set up on this phone. Write to ${LEGAL_CONTACT}.`));
}

/** Profile rows required for store review: Blocked users, Contact support, Report a problem. Same on every role's Profile. */
export function ProfileHelpRows() {
  const router = useRouter();
  const version = Constants.expoConfig?.version ?? '';
  const rows: { icon: IonName; title: string; sub: string; onPress: () => void }[] = [
    { icon: 'ban-outline', title: 'Blocked users', sub: 'See and unblock people you blocked', onPress: () => router.push('/blocked-users' as never) },
    { icon: 'mail-outline', title: 'Contact support', sub: LEGAL_CONTACT, onPress: () => mail('Wamapp support') },
    {
      icon: 'bug-outline',
      title: 'Report a problem',
      sub: 'Tell us what went wrong',
      onPress: () => mail('Wamapp problem report', `\n\n---\nWamapp ${version} · ${Platform.OS} ${String(Platform.Version)}\nPlease describe the problem above this line.`),
    },
  ];
  return (
    <View style={{ gap: 8, marginBottom: 18 }}>
      {rows.map((r) => (
        <Pressable key={r.title} style={st.link} onPress={r.onPress} accessibilityRole="button" accessibilityLabel={r.title}>
          <View style={st.icon}>
            <Ionicons name={r.icon} size={18} color={colors.teal} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.title}>{r.title}</Text>
            <Text style={st.sub}>{r.sub}</Text>
          </View>
          <Text style={st.chev}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 14 },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  chev: { fontSize: 20, color: colors.muted },
});
