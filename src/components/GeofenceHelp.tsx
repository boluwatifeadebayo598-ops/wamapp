import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAttendance } from '../context/AttendanceContext';
import { Icon } from './Icon';
import { colors, font, radius } from '../theme/tokens';

/**
 * Shown under "Outside geofence": the real distance (when known), why the position could not be read (weak GPS, permission),
 * and a Refresh button that reloads the branch circle (after the location / radius was changed) and re-reads the position.
 */
export function GeofenceHelp() {
  const a = useAttendance();
  const showDistance = a.distanceM != null && a.allowedM != null;
  return (
    <View style={styles.wrap}>
      {showDistance ? (
        <Text style={styles.line}>
          You are about {a.distanceM} m from {a.branchLabel}. Allowed: {a.allowedM} m.
        </Text>
      ) : null}
      {a.accuracyM != null ? (
        <Text style={styles.note}>
          Your phone says its position is accurate to about {a.accuracyM} m
          {a.accuracyM > 100 ? '. A bigger number means a weaker signal: turn on Wi-Fi and Precise Location.' : '.'}
        </Text>
      ) : null}
      {a.geoNote ? <Text style={styles.note}>{a.geoNote}</Text> : null}
      <Pressable
        onPress={() => void a.refreshGeofence()}
        disabled={a.geoBusy}
        style={({ pressed }) => [styles.btn, (pressed || a.geoBusy) && { opacity: 0.8 }]}
        accessibilityRole="button"
        accessibilityLabel="Refresh my location"
      >
        {a.geoBusy ? <ActivityIndicator size="small" color={colors.teal} /> : <Icon name="map" size={15} color={colors.teal} />}
        <Text style={styles.btnText}>{a.geoBusy ? 'Checking your location…' : 'Refresh location'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8, gap: 6, alignItems: 'flex-start' },
  line: { fontFamily: font.medium, fontSize: 13, color: colors.ink },
  note: { fontFamily: font.regular, fontSize: 12, color: colors.muted, lineHeight: 17 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.teal,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 2,
  },
  btnText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
});
