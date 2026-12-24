import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen, ScreenHeader } from '../../../../src/components';
import { getWorker } from '../../../../src/data/mock';
import { loadManagerStanding } from '../../../../src/lib/standing';
import { getOrgPerson } from '../../../../src/lib/people';
import { colors, font, radius } from '../../../../src/theme/tokens';

export default function WhyStanding() {
  const [why, setWhy] = useState<string[]>([]);
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const [sessionLive, setSessionLive] = useState<boolean | null>(null);
  const [liveName, setLiveName] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getOrgPerson(String(workerId)).then(({ person, live }) => {
      if (cancelled) return;
      setSessionLive(live);
      setLiveName(live && person ? person.name : null);
    });
    return () => {
      cancelled = true;
    };
  }, [workerId]);
  const w = sessionLive === false ? getWorker(String(workerId)) : undefined;

  useEffect(() => {
    let active = true;
    void loadManagerStanding(String(workerId), '3M').then((row) => {
      if (active) setWhy(row.why);
    });
    return () => {
      active = false;
    };
  }, [workerId]);

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Why this standing" />
      <Text style={styles.p}>{(liveName || w?.name) ?? 'Worker'} · explanatory factors</Text>
      <View style={{ gap: 10, marginTop: 4 }}>
        {why.map((line, i) => (
          <View key={i} style={styles.card}>
            <Text style={styles.num}>{i + 1}</Text>
            <Text style={styles.body}>{line}</Text>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 8 },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  num: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.soft,
    textAlign: 'center',
    lineHeight: 24,
    fontFamily: font.bold,
    fontSize: 12,
    color: colors.teal,
    overflow: 'hidden',
  },
  body: { flex: 1, fontFamily: font.regular, fontSize: 14, color: colors.ink, lineHeight: 20 },
});
