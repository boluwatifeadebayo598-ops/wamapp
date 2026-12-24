import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen } from '../../src/components';
import { TimeField } from '../../src/components/TimeField';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { durationLabel, isOvernight, isTime, padTime } from '../../src/lib/schedule';
import { colors, font } from '../../src/theme/tokens';

export default function Hours() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const valid = isTime(data.workStart) && isTime(data.workEnd) && padTime(data.workStart) !== padTime(data.workEnd);
  const dur = valid ? durationLabel(data.workStart, data.workEnd) : '';
  return (
    <Screen scroll>
      <ProgressHeader step={13} total={totalSteps} stage="Schedule" />
      <Text style={styles.h}>Working hours</Text>
      <Text style={styles.p}>The daily window for everyone, in your company's time zone (you can change the zone later in Working hours). Next you will set how many minutes of grace people get.</Text>
      <View style={styles.times}>
        <TimeField label="Starts" value={data.workStart} onChange={(v) => update({ workStart: v })} />
        <TimeField label="Ends" value={data.workEnd} onChange={(v) => update({ workEnd: v })} />
      </View>
      {valid ? (
        <Text style={styles.note}>
          {dur}
          {isOvernight(data.workStart, data.workEnd) ? ' · overnight (ends next day)' : ''}
        </Text>
      ) : (
        <Text style={styles.warn}>Use times like 08:00 and 17:00. Start and end must be different.</Text>
      )}
      <Button style={{ marginTop: 20 }} label="Continue" disabled={!valid} onPress={() => router.push('/onboarding/grace')} />
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
  times: { flexDirection: 'row', gap: 12, marginTop: 24 },
  note: { fontFamily: font.medium, fontSize: 13, color: colors.teal, marginTop: 12 },
  warn: { fontFamily: font.medium, fontSize: 13, color: colors.danger, marginTop: 12 },
});
