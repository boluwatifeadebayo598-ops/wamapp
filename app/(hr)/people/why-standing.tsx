import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, ScreenHeader } from '../../../src/components';
import { getWorker } from '../../../src/data/mock';
import { getOrgPerson } from '../../../src/lib/people';
import { loadManagerStanding } from '../../../src/lib/standing';
import { colors, font, radius } from '../../../src/theme/tokens';

export default function HrWhyStanding() {
  const [why, setWhy] = useState<string[]>([]);
  const [live, setLive] = useState(false);
  const [sessionLive, setSessionLive] = useState<boolean | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    void loadManagerStanding(String(workerId), '3M').then((row) => {
      if (!active) return;
      setWhy(row.why);
      setLive(row.live);
    });
    void getOrgPerson(String(workerId)).then(({ person, live: isLive }) => {
      if (!active) return;
      setSessionLive(isLive);
      setDisplayName(isLive && person ? person.name : null);
    });
    return () => {
      active = false;
    };
  }, [workerId]);

  const mock = sessionLive === false ? getWorker(String(workerId)) : undefined;
  const name = displayName || mock?.name || 'Worker';

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader
        title="Why this standing"
        onBack={() =>
          router.dismissTo({
            pathname: '/(hr)/people/standing',
            params: { workerId: String(workerId) },
          })
        }
      />
      <Text style={styles.p}>
        {name} · {live ? 'live factors' : 'explanatory factors'}
      </Text>
      <View style={{ gap: 10, marginTop: 4 }}>
        {why.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No published standing factors for this period yet.' : 'No factors.'}
          </Text>
        ) : (
          why.map((line, i) => (
            <View key={i} style={styles.card}>
              <Text style={styles.num}>{i + 1}</Text>
              <Text style={styles.body}>{line}</Text>
            </View>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 8 },
  empty: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8 },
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
