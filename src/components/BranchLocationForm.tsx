import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from './Button';
import { LocationSetter } from './LocationSetter';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { TextField } from './TextField';
import { getBranch } from '../data/mock';
import {
  getBranchForLocation,
  listBranchManagerCandidates,
  setBranchManagerLive,
  updateBranchCoordsLive,
  updateBranchDetailsLive,
  type BranchManagerCandidate,
} from '../lib/structure';
import { colors, font, radius } from '../theme/tokens';
import { checkCoordinateInputs, DEFAULT_RADIUS_M } from '../utils/coords';
import { invalidateBranchLocationStatus } from '../lib/geofence';

type Props = {
  branchId: string;
  /** CEO can also choose the branch manager; HR only fixes the position. */
  showManager?: boolean;
  title?: string;
};

/** Edit one branch: details + "Set location" (GPS / manual lat, lng, radius). Used by CEO and HR. */
export function BranchLocationForm({ branchId, showManager = true, title = 'Edit location' }: Props) {
  const router = useRouter();
  const [name, setName] = useState('Location');
  const [address, setAddress] = useState('');
  const [stateName, setStateName] = useState('');
  const [region, setRegion] = useState('');
  const [managerId, setManagerId] = useState<string | null>(null);
  const [origManagerId, setOrigManagerId] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<BranchManagerCandidate[]>([]);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radiusText, setRadiusText] = useState(String(DEFAULT_RADIUS_M));
  const [coordsSet, setCoordsSet] = useState(false);
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getBranchForLocation(String(branchId)).then(({ branch, live: isLive }) => {
      if (cancelled) return;
      setLive(isLive);
      setReady(true);
      if (isLive) {
        // Live: only real branch row — never Accra/Lagos demo coords from mock ids.
        if (branch) {
          setName(branch.name);
          setAddress(branch.address ?? '');
          setStateName(branch.state ?? '');
          setRegion(branch.region ?? '');
          setManagerId(branch.managerUserId);
          setOrigManagerId(branch.managerUserId);
          setLat(branch.lat != null ? String(branch.lat) : '');
          setLng(branch.lng != null ? String(branch.lng) : '');
          setRadiusText(String(branch.radius_m ?? DEFAULT_RADIUS_M));
          setCoordsSet(branch.lat != null && branch.lng != null);
        } else {
          setName('Location');
          setAddress('');
          setLat('');
          setLng('');
          setCoordsSet(false);
        }
        return;
      }
      const demo = getBranch(String(branchId));
      if (demo) {
        setName(demo.name);
        setLat(demo.coords.lat?.toString() ?? '');
        setLng(demo.coords.lng?.toString() ?? '');
        setCoordsSet(!!demo.coordsSet);
      }
    });
    void listBranchManagerCandidates(String(branchId)).then((rows) => {
      if (!cancelled) setCandidates(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [branchId]);

  const onSave = async () => {
    if (busy) return;
    const check = checkCoordinateInputs(lat, lng, radiusText);
    if (!check.ok) {
      Alert.alert('Check the location', check.error);
      return;
    }
    setBusy(true);
    try {
      const [coordsRes, detailRes] = await Promise.all([
        updateBranchCoordsLive({
          branchId: String(branchId),
          lat: check.lat,
          lng: check.lng,
          radius_m: check.radius,
        }),
        updateBranchDetailsLive({
          branchId: String(branchId),
          address: address.trim() || null,
          name: name.trim() || undefined,
          state: stateName.trim() || null,
          region: region.trim() || null,
        }),
      ]);
      if (!coordsRes.ok) {
        Alert.alert('Could not save', coordsRes.error ?? 'Try again.');
        return;
      }
      if (!detailRes.ok) {
        Alert.alert('Could not save address', detailRes.error ?? 'Try again.');
        return;
      }
      if (managerId !== origManagerId) {
        const mgrRes = await setBranchManagerLive({ branchId: String(branchId), managerUserId: managerId });
        if (!mgrRes.ok) {
          Alert.alert('Saved, but manager not changed', mgrRes.error ?? 'Try again.');
          return;
        }
      }
      invalidateBranchLocationStatus();
      if (coordsRes.usedLive) {
        Alert.alert('Location updated', 'Address and geofence saved.');
      } else {
        Alert.alert('Demo only', 'Sign in to save location to your organisation.');
      }
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={title} />
      <Text style={styles.h}>{ready ? name : '…'}</Text>
      <Text style={[styles.p, ready && !coordsSet && live ? { color: colors.danger } : null]}>
        {!ready
          ? 'Loading…'
          : coordsSet
            ? 'Update coordinates'
            : 'No map position yet — workers cannot check in until you set the location'}
        {live ? ' · live' : ''}
      </Text>
      <TextField
        label="Branch name"
        value={name}
        onChangeText={setName}
        placeholder="Branch name"
        style={{ marginBottom: 12 }}
      />
      <TextField
        label="State"
        value={stateName}
        onChangeText={setStateName}
        placeholder="e.g. Lagos (groups branches for State managers)"
        style={{ marginBottom: 12 }}
      />
      <TextField
        label="Region"
        value={region}
        onChangeText={setRegion}
        placeholder="e.g. South West (groups branches for Regional managers)"
        style={{ marginBottom: 12 }}
      />
      <TextField
        label="Address"
        value={address}
        onChangeText={setAddress}
        placeholder="Street / area"
        style={{ marginBottom: 12 }}
      />
      <LocationSetter
        lat={lat}
        lng={lng}
        radius={radiusText}
        placeName={name && name !== 'Location' ? name : undefined}
        onChange={(p) => {
          if (p.lat !== undefined) setLat(p.lat);
          if (p.lng !== undefined) setLng(p.lng);
          if (p.radius !== undefined) setRadiusText(p.radius);
        }}
      />
      {live && showManager ? (
        <>
          <Text style={styles.label}>Branch Manager</Text>
          <View style={styles.chips}>
            <Pressable
              onPress={() => setManagerId(null)}
              style={[styles.chip, managerId === null && styles.chipOn]}
            >
              <Text style={[styles.chipText, managerId === null && styles.chipTextOn]}>None</Text>
            </Pressable>
            {candidates.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setManagerId(c.id)}
                style={[styles.chip, managerId === c.id && styles.chipOn]}
              >
                <Text style={[styles.chipText, managerId === c.id && styles.chipTextOn]}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <Button
        label="Save location"
        disabled={!ready || !checkCoordinateInputs(lat, lng, radiusText).ok}
        loading={busy}
        onPress={onSave}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 13, color: colors.ink },
  chipTextOn: { color: '#fff' },
  h: {
    fontFamily: font.bold,
    fontSize: 24,
    color: colors.ink,
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  p: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginBottom: 16,
  },
});
