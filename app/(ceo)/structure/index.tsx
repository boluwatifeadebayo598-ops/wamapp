import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import { useRouter } from 'expo-router';
import {Screen, ScreenHeader} from '../../../src/components';
import { useOrg } from '../../../src/context/OrgContext';
import { colors, font, radius } from '../../../src/theme/tokens';

export default function StructureHub() {
  const router = useRouter();
  const { orgMode } = useOrg();
  const items = [
    { title: 'Titles & wording', route: '/(ceo)/structure/titles', sub: 'Senior Pastor, Principal, Teacher… your own titles' },
    { title: 'Create department', route: '/(ceo)/structure/create-dept', sub: 'Add, edit, delete · HOD optional' },
    { title: 'Create role', route: '/(ceo)/structure/create-role', sub: 'Job titles (Cleaner, Accountant…)' },
    ...(orgMode === 'multi'
      ? [{ title: 'Create branch', route: '/(ceo)/structure/create-branch', sub: 'Country, state / region + coordinates' }]
      : []),
    { title: 'Working hours & shifts', route: '/(ceo)/work-hours', sub: 'Fixed or shifts · grace · working days · holidays' },
    { title: 'Bulk invite upload', route: '/(ceo)/structure/bulk-upload', sub: 'CSV of workers · invites + email' },
    { title: 'Location settings', route: '/(ceo)/locations', sub: 'Coords set / missing' },
  ];

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Structure" href="/(ceo)/profile" replace />
      <Text style={styles.h}>Structure</Text>
      <Text style={styles.p}>Departments, roles, branches, and bulk imports</Text>
      <View style={{ gap: 10, marginTop: 16 }}>
        {items.map((i) => (
          <Pressable key={i.route} style={styles.card} onPress={() => router.push(i.route as never)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{i.title}</Text>
              <Text style={styles.meta}>{i.sub}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16 },
  title: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  chev: { fontSize: 22, color: colors.muted } });
