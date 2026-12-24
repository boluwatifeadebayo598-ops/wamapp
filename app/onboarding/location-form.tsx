import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, LocationSetter, ProgressHeader, Screen, TextField } from '../../src/components';
import { checkCoordinateInputs } from '../../src/utils/coords';
import { useOnboarding } from '../../src/context/OnboardingContext';
import { colors, font } from '../../src/theme/tokens';

export default function LocationForm() {
  const router = useRouter();
  const { data, update, totalSteps } = useOnboarding();
  const isMulti = data.locationsMode === 'multiple';
  const title = isMulti ? 'Headquarters' : 'Your location';
  const can =
    Boolean(data.locationName.trim() && data.locationCity.trim()) &&
    checkCoordinateInputs(data.locationLat, data.locationLng, data.locationRadius).ok;
  return (
    <Screen scroll>
      <ProgressHeader step={10} total={totalSteps} stage="Locations" />
      <Text style={styles.h}>{title}</Text>
      <Text style={styles.p}>
        {isMulti
          ? `Set HQ first. You listed ${data.branchCount} locations — branches can be added after setup.`
          : 'Name the site workers will check into.'}
        {' '}
        Set the location below: stand at the site and tap “Use my current location”, or type the coordinates. They power geofenced check-in.
      </Text>
      <View style={{ gap: 14, marginTop: 20 }}>
        <TextField
          label="Location name"
          value={data.locationName}
          onChangeText={(t) => update({ locationName: t })}
          placeholder="e.g. Ilori HQ"
        />
        <TextField
          label="Address"
          value={data.locationAddress}
          onChangeText={(t) => update({ locationAddress: t })}
          placeholder="Street / area (e.g. 12 Ring Road)"
        />
        <TextField
          label="City"
          value={data.locationCity}
          onChangeText={(t) => update({ locationCity: t })}
          placeholder="Lagos"
        />
        <TextField
          label="Country"
          value={data.locationCountry}
          onChangeText={(t) => update({ locationCountry: t })}
          placeholder="Nigeria"
        />
        <LocationSetter
          lat={data.locationLat}
          lng={data.locationLng}
          radius={data.locationRadius}
          placeName={data.locationName.trim() || undefined}
          onChange={(p) =>
            update({
              ...(p.lat !== undefined ? { locationLat: p.lat } : {}),
              ...(p.lng !== undefined ? { locationLng: p.lng } : {}),
              ...(p.radius !== undefined ? { locationRadius: p.radius } : {}),
            })
          }
        />
        <Button
          label="Continue"
          disabled={!can}
          onPress={() => router.push('/onboarding/work-model')}
        />
      </View>
    </Screen>
  );
}
const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 26, color: colors.ink, letterSpacing: -0.5, marginTop: 12 },
  p: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8, lineHeight: 20 },
});
