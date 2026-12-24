import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button } from '../../src/components/Button';
import { Screen } from '../../src/components/Screen';
import { TextField } from '../../src/components/TextField';
import { getCurrentCoords } from '../../src/lib/geofence';
import {
  getMyHomeLocation,
  HOME_RADIUS_DEFAULT,
  HOME_RADIUS_MAX,
  HOME_RADIUS_MIN,
  submitHomeLocation,
  validateHomeInput,
  type HomeLocation,
} from '../../src/lib/homeLocation';
import { getMyProfile } from '../../src/lib/session';
import { parseCoordinate, splitCoordinatePair } from '../../src/utils/coords';
import { colors, font, radius } from '../../src/theme/tokens';
import { homeForRole, type DemoRole } from '../../src/utils/storage';

/**
 * Remote / hybrid first sign-in: "Set your home location".
 * It is sent to HR/Admin for approval; until then this screen shows "waiting for approval".
 */
export default function HomeLocationScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [home, setHome] = useState<HomeLocation | null>(null);
  const [role, setRole] = useState<DemoRole>('worker');
  const [editing, setEditing] = useState(false);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radiusText, setRadiusText] = useState(String(HOME_RADIUS_DEFAULT));
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // no spinner on re-focus: the last screen stays until the fresh status replaces it (first visit shows it once)
    const [profile, res] = await Promise.all([getMyProfile(), getMyHomeLocation()]);
    if (profile?.role) setRole(profile.role as DemoRole);
    setHome(res.home);
    if (res.error) setError(res.error);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const useDevice = async () => {
    setLocating(true);
    setError(null);
    const loc = await getCurrentCoords();
    setLocating(false);
    if (!loc.ok) {
      setError(loc.error);
      return;
    }
    setLat(loc.coords.lat.toFixed(6));
    setLng(loc.coords.lng.toFixed(6));
  };

  const parsedLat = parseCoordinate(lat) ?? NaN;
  const parsedLng = parseCoordinate(lng) ?? NaN;
  const parsedRadius = parseCoordinate(radiusText) ?? NaN;
  const formError =
    lat.trim() && lng.trim()
      ? Number.isNaN(parsedLat) || Number.isNaN(parsedLng)
        ? 'Latitude and longitude must be plain numbers like 6.5244 and 3.3792 (use - for south / west).'
        : validateHomeInput(parsedLat, parsedLng, parsedRadius)
      : null;
  // "6.5244, 3.3792" pasted from Google Maps fills both boxes
  const onLatChange = (t: string) => {
    const pair = splitCoordinatePair(t);
    if (pair) {
      setLat(pair.lat);
      setLng(pair.lng);
    } else setLat(t);
  };
  const canSubmit = !!lat.trim() && !!lng.trim() && !formError && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const res = await submitHomeLocation({
      lat: parsedLat,
      lng: parsedLng,
      radiusM: parsedRadius,
      address,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not send your home location.');
      return;
    }
    setEditing(false);
    await load();
  };

  const goHome = () => router.replace(homeForRole(role) as never);

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={colors.teal} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  const showForm = editing || !home || home.status === 'rejected';

  return (
    <Screen scroll>
      <Text style={styles.h}>Set your home location</Text>

      {showForm ? (
        <>
          <Text style={styles.p}>
            You work remotely or hybrid, so HR/Admin needs to approve where you clock in from. Use your phone's location while
            you are at home, or type the coordinates. You can clock in from home once it is approved.
          </Text>
          {home?.status === 'rejected' ? (
            <View style={[styles.card, { backgroundColor: colors.softWarn }]}>
              <Text style={[styles.cardTitle, { color: colors.warning }]}>Not approved</Text>
              <Text style={styles.cardBody}>
                HR/Admin did not approve your last home location{home.decisionNote ? `: ${home.decisionNote}` : ''}. Send a new one.
              </Text>
            </View>
          ) : null}

          <Button
            label={locating ? 'Reading your location…' : 'Use my current location'}
            variant="secondary"
            loading={locating}
            onPress={() => void useDevice()}
            style={{ marginBottom: 14 }}
          />
          <TextField
            label="Latitude"
            value={lat}
            onChangeText={onLatChange}
            keyboardType="numbers-and-punctuation"
            placeholder="e.g. 6.524400"
            style={{ marginBottom: 12 }}
          />
          <TextField
            label="Longitude"
            value={lng}
            onChangeText={setLng}
            keyboardType="numbers-and-punctuation"
            placeholder="e.g. 3.379200"
            style={{ marginBottom: 12 }}
          />
          <TextField
            label={`Radius in metres (${HOME_RADIUS_MIN}–${HOME_RADIUS_MAX})`}
            value={radiusText}
            onChangeText={setRadiusText}
            keyboardType="number-pad"
            style={{ marginBottom: 12 }}
          />
          <TextField
            label="Address or note (optional)"
            value={address}
            onChangeText={setAddress}
            style={{ marginBottom: 12 }}
          />
          {formError || error ? <Text style={styles.err}>{formError ?? error}</Text> : null}
          <Button label={busy ? 'Sending…' : 'Send for approval'} disabled={!canSubmit} loading={busy} onPress={() => void submit()} />
        </>
      ) : home.status === 'pending' ? (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Waiting for approval</Text>
            <Text style={styles.cardBody}>
              Your home location ({home.lat.toFixed(5)}, {home.lng.toFixed(5)} · {home.radiusM} m) was sent to HR/Admin. You
              will get a notification when it is decided. Until then you cannot clock in from home
              {` `}(hybrid staff can still clock in at the branch).
            </Text>
          </View>
          <Button label="Refresh status" variant="secondary" onPress={() => void load()} style={{ marginBottom: 8 }} />
          <Button
            label="Change location"
            variant="ghost"
            onPress={() => {
              setLat(String(home.lat));
              setLng(String(home.lng));
              setRadiusText(String(home.radiusM));
              setAddress(home.address ?? '');
              setEditing(true);
            }}
            style={{ marginBottom: 8 }}
          />
          <Button label="Continue to the app" onPress={goHome} />
        </>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Approved</Text>
            <Text style={styles.cardBody}>
              Your home location ({home.lat.toFixed(5)}, {home.lng.toFixed(5)} · {home.radiusM} m) is approved. You can clock in
              from home.
            </Text>
          </View>
          <Button label="Continue to the app" onPress={goHome} style={{ marginBottom: 8 }} />
          <Button
            label="Change location (needs approval again)"
            variant="ghost"
            onPress={() => {
              Alert.alert(
                'Change home location?',
                'A new location must be approved again. You cannot clock in from home until it is.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Change',
                    onPress: () => {
                      setLat(String(home.lat));
                      setLng(String(home.lng));
                      setRadiusText(String(home.radiusM));
                      setAddress(home.address ?? '');
                      setEditing(true);
                    },
                  },
                ],
              );
            }}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 6, marginBottom: 16, lineHeight: 19 },
  err: { fontFamily: font.regular, fontSize: 13, color: colors.danger, marginBottom: 10, lineHeight: 19 },
  card: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 14,
    marginTop: 14,
    marginBottom: 16,
  },
  cardTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.teal },
  cardBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, lineHeight: 19 },
});
