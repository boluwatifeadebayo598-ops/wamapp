import { creatorRoleOf, industryFor } from '../../src/lib/orgTerms';
import { useOnboardingNav } from '../../src/components/useOnboardingNav';
import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, ProgressHeader, Screen } from '../../src/components';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { useOrg } from '../../src/context/OrgContext';
import { DEFAULT_GRACE, isOvernight, parseGrace } from '../../src/lib/schedule';
import { colors, font, radius, shadow } from '../../src/theme/tokens';
import { homeForRole, setDemoRole, setSessionLoggedIn } from '../../src/utils/storage';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.k}>{label}</Text>
      <Text style={styles.v}>{value}</Text>
    </View>
  );
}

export default function Review() {
  const router = useRouter();
  const { data, complete, totalSteps } = useOnboarding();
  const nav = useOnboardingNav();
  const { setOrgMode, setHasRemotes } = useOrg();
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    setBusy(true);
    try {
      const result = await complete();
      if (result.needsSignIn) {
        Alert.alert(
          'Sign in to finish',
          'Your setup is saved on this phone. Confirm your email if asked, then sign in with your email and password — you will continue right here.',
          [{ text: 'Go to sign in', onPress: () => router.replace('/login') }],
        );
        return;
      }
      if (result.error) {
        // Do not open the app with a half-created organisation: stay here so they can retry.
        Alert.alert(
          'Could not finish setup',
          `${result.error}\n\nYour answers are saved. Fix the issue (or check your connection) and tap Finish again.`,
        );
        return;
      }
      if (result.scheduleWarning) {
        Alert.alert(
          'Working hours not saved',
          `Your organisation is ready, but the working hours / shifts could not be saved (${result.scheduleWarning}).\n\nOpen Profile › Working hours & shifts to set them.`,
        );
      }
      setOrgMode(data.locationsMode === 'one' ? 'single' : 'multi');
      setHasRemotes(data.workModel === 'Remote only' || data.workModel === 'Hybrid');
      // The leader lands on the CEO Home; an Admin lands on the HR/Admin Home (with "Invite your CEO").
      const role = creatorRoleOf(data.founderRole);
      await setDemoRole(role);
      await setSessionLoggedIn(true);
      // replace (not push): onboarding must not stay under Home in the back stack.
      router.replace(homeForRole(role));
    } finally {
      setBusy(false);
    }
  };

  const grace = parseGrace(data.graceMinutes) ?? DEFAULT_GRACE;

  return (
    <Screen scroll>
      <ProgressHeader step={15} total={totalSteps} stage="Review" />
      <Text style={styles.h}>Review setup</Text>
      <Text style={styles.p}>Confirm details — you can change most of these later in Profile.</Text>
      <View style={styles.card}>
        <Text style={styles.section}>Organization</Text>
        <Row label="Company" value={data.companyName || '—'} />
        <Row label="Country" value={data.country || data.locationCountry || '—'} />
        <Row label="You are" value={data.founderRole === 'Admin' ? 'Admin (the leader joins by invite)' : data.founderRole || '—'} />
        <Row
          label="Type"
          value={data.orgType === 'Other' ? data.orgTypeOther : data.orgType || '—'}
        />
        <Row label="Team size" value={data.teamSize || '—'} />
        <Row label="Industry" value={industryFor(data.orgType === 'Other' ? data.orgTypeOther || data.orgType : data.orgType, data.industry) || '—'} />
      </View>
      <View style={styles.card}>
        <Text style={styles.section}>Locations</Text>
        <Row
          label="Mode"
          value={
            data.locationsMode === 'multiple' ? `Multiple (${data.branchCount})` : 'One location'
          }
        />
        <Row
          label={data.locationsMode === 'multiple' ? 'HQ' : 'Site'}
          value={`${data.locationName}, ${data.locationCity}`}
        />
      </View>
      <View style={styles.card}>
        <Text style={styles.section}>Work & schedule</Text>
        <Row label="Model" value={data.workModel || '—'} />
        <Row label="Schedule" value={data.hasShifts ? 'Shifts' : 'Fixed hours'} />
        {data.hasShifts ? (
          data.shifts.map((s) => (
            <Row key={s.name} label={s.name} value={`${s.start} – ${s.end}${isOvernight(s.start, s.end) ? ' (overnight)' : ''}`} />
          ))
        ) : (
          <Row label="Hours" value={`${data.workStart} – ${data.workEnd}`} />
        )}
        <Row label="Grace time" value={grace === 0 ? 'None' : `${grace} min`} />
        <Row label="Days" value={data.workingDays.join(', ')} />
        <Button
          style={{ marginTop: 10 }}
          variant="secondary"
          label="Change schedule"
          onPress={() => router.push('/onboarding/shifts-yes-no')}
        />
      </View>
      <Button
        style={{ marginTop: 8 }}
        label="Finish & open Wamapp"
        loading={busy}
        onPress={finish}
      />
      <Button
        style={{ marginTop: 4, marginBottom: 24 }}
        variant="ghost"
        label="Start over"
        onPress={nav.startOver}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: {
    fontFamily: font.bold,
    fontSize: 26,
    color: colors.ink,
    letterSpacing: -0.5,
    marginTop: 12,
  },
  p: {
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.muted,
    marginTop: 8,
    lineHeight: 20,
    marginBottom: 16,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow.card,
  },
  section: {
    fontFamily: font.semibold,
    fontSize: 13,
    color: colors.teal,
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
  },
  k: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  v: { fontFamily: font.medium, fontSize: 13, color: colors.ink, flexShrink: 1, textAlign: 'right' },
});
