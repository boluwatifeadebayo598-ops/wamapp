import React, { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, LocationSetter, Screen, TextField, ScreenHeader } from '../../../src/components';
import { checkCoordinateInputs, DEFAULT_RADIUS_M } from '../../../src/utils/coords';
import { invalidateBranchLocationStatus } from '../../../src/lib/geofence';
import { createBranchLive } from '../../../src/lib/structure';
import { colors, font } from '../../../src/theme/tokens';
import { isFromHome } from '../../../src/utils/navOrigin';
import { BranchManagerInvite } from '../../../src/components/BranchManagerInvite';

export default function CreateBranch() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromHome = isFromHome(from);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('');
  const [stateName, setStateName] = useState('');
  const [region, setRegion] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radiusText, setRadiusText] = useState(String(DEFAULT_RADIUS_M));
  const [busy, setBusy] = useState(false);
  // Step 2 ("Who manages this branch?"): shown after a live create. A branch only ever exists in a multi-location company.
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null);

  const onCreate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const check = checkCoordinateInputs(lat, lng, radiusText);
      if (!check.ok) {
        Alert.alert('Set the branch location', check.error);
        return;
      }
      const res = await createBranchLive({
        name: name.trim(),
        address: address.trim() || undefined,
        country: country.trim(),
        state: stateName.trim() || undefined,
        region: region.trim() || undefined,
        lat: check.lat,
        lng: check.lng,
        radius_m: check.radius,
      });
      if (!res.ok) {
        Alert.alert('Could not create branch', res.error ?? 'Try again.');
        return;
      }
      invalidateBranchLocationStatus();
      if (res.usedLive) {
        if (res.id) {
          setCreated({ id: res.id, name: name.trim() });
          return;
        }
        Alert.alert('Created', `${name.trim()} · ${country.trim()} saved.`);
      } else {
        Alert.alert('Demo only', 'Sign in to create branches in your organisation.');
      }
      if (fromHome) router.replace('/(ceo)/home' as never);
      else router.back();
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <BranchManagerInvite
        branchId={created.id}
        branchName={created.name}
        backHref={fromHome ? '/(ceo)/home' : '/(ceo)/structure'}
        doneHref={fromHome ? '/(ceo)/home' : '/(ceo)/structure'}
        skippable
      />
    );
  }

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Add branch" href="/(ceo)/structure" homeHref="/(ceo)/home" />
      <Text style={styles.h}>Create branch</Text>
      <TextField
        label="Branch name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Abuja Hub"
        style={{ marginBottom: 12 }}
      />
      <TextField
        label="Address"
        value={address}
        onChangeText={setAddress}
        placeholder="Street / area"
        style={{ marginBottom: 12 }}
      />
      <TextField
        label="Country"
        value={country}
        onChangeText={setCountry}
        placeholder="Nigeria"
        style={{ marginBottom: 12 }}
      />
      <TextField
        label="State"
        value={stateName}
        onChangeText={setStateName}
        placeholder="e.g. Lagos — groups branches for State managers"
        style={{ marginBottom: 12 }}
      />
      <TextField
        label="Region"
        value={region}
        onChangeText={setRegion}
        placeholder="e.g. South West — groups branches for Regional managers"
        style={{ marginBottom: 12 }}
      />
      <LocationSetter
        lat={lat}
        lng={lng}
        radius={radiusText}
        placeName={name.trim() || undefined}
        onChange={(p) => {
          if (p.lat !== undefined) setLat(p.lat);
          if (p.lng !== undefined) setLng(p.lng);
          if (p.radius !== undefined) setRadiusText(p.radius);
        }}
      />
      {!checkCoordinateInputs(lat, lng, radiusText).ok ? (
        <Text style={styles.need}>Set the branch location above (current location or latitude + longitude) to continue.</Text>
      ) : null}
      <Button
        label="Create branch"
        disabled={!name.trim() || !country.trim() || !checkCoordinateInputs(lat, lng, radiusText).ok}
        loading={busy}
        onPress={onCreate}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  need: { fontFamily: font.regular, fontSize: 12, color: colors.warning, marginBottom: 8 },
  h: {
    fontFamily: font.bold,
    fontSize: 24,
    color: colors.ink,
    letterSpacing: -0.4,
    marginBottom: 16,
  },
});
