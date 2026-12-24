import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useAttendance } from '../context/AttendanceContext';
import { allowDemoLogin } from '../lib/appEnv';
import { colors, font, radius } from '../theme/tokens';

/**
 * Demo-only geofence flip. Hidden for live Supabase sessions.
 * Shown only when allowDemoLogin() and not live (mock / offline QA).
 */
export function DemoGeofenceToggle() {
  const a = useAttendance();
  if (!allowDemoLogin() || a.live) return null;

  return (
    <Pressable style={styles.geoToggle} onPress={() => a.setInsideGeofence(!a.insideGeofence)}>
      <Text style={styles.geoToggleText}>
        Demo geofence: {a.insideGeofence ? 'Inside' : 'Outside'} (tap to flip)
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  geoToggle: {
    marginTop: 16,
    marginBottom: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.soft,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  geoToggleText: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.muted,
  },
});
