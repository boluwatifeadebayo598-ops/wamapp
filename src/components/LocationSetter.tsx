import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from './Button';
import { TextField } from './TextField';
import { getCurrentCoords } from '../lib/geofence';
import { checkCoordinateInputs, coordText, splitCoordinatePair } from '../utils/coords';
import { colors, font, radius as r } from '../theme/tokens';

type Props = {
  lat: string;
  lng: string;
  /** Radius in metres, as text. Omit radius props to hide the radius field (e.g. when it is not stored). */
  radius?: string;
  onChange: (patch: { lat?: string; lng?: string; radius?: string }) => void;
  /** Name of the place, used in the helper text. */
  placeName?: string;
};

/**
 * "Set location" block: use the phone's current GPS position OR type latitude / longitude by hand,
 * plus the check-in radius. Stand at the branch (door / front desk) when you tap "Use my current location".
 */
export function LocationSetter({ lat, lng, radius, onChange, placeName }: Props) {
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const useHere = async () => {
    if (locating) return;
    setLocating(true);
    setNote(null);
    try {
      const res = await getCurrentCoords();
      if (!res.ok) {
        setNote({ tone: 'error', text: res.error });
        return;
      }
      onChange({ lat: coordText(res.coords.lat), lng: coordText(res.coords.lng) });
      const acc = res.coords.accuracy != null ? ` (accuracy about ${Math.round(res.coords.accuracy)} m)` : '';
      setNote({ tone: 'ok', text: `Position taken from this phone${acc}. Check it, then save.` });
    } finally {
      setLocating(false);
    }
  };

  const check = lat.trim() || lng.trim() ? checkCoordinateInputs(lat, lng, radius ?? '') : null;
  const bad = check && !check.ok ? check.error : null;

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Set location</Text>
      <Text style={styles.help}>
        Workers can only check in inside this circle. Stand at {placeName ? placeName : 'the branch'} and tap the button, or
        type the coordinates (in Google Maps: press and hold on the spot, then tap the numbers to copy).
      </Text>
      <Button
        label={locating ? 'Getting position…' : 'Use my current location'}
        variant="secondary"
        loading={locating}
        onPress={useHere}
      />
      {note ? (
        <Text style={[styles.note, note.tone === 'error' ? styles.noteErr : styles.noteOk]}>{note.text}</Text>
      ) : null}
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Latitude"
            value={lat}
            onChangeText={(t) => {
              // "6.5244, 3.3792" pasted from Google Maps / WhatsApp fills both boxes
              const pair = splitCoordinatePair(t);
              onChange(pair ? { lat: pair.lat, lng: pair.lng } : { lat: t });
            }}
            placeholder="6.5244"
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Longitude"
            value={lng}
            onChangeText={(t) => onChange({ lng: t })}
            placeholder="3.3792"
            keyboardType="numbers-and-punctuation"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      </View>
      {radius !== undefined ? (
        <TextField
          label="Check-in radius (metres)"
          value={radius}
          onChangeText={(t) => onChange({ radius: t.replace(/[^0-9]/g, '') })}
          placeholder="200"
          keyboardType="number-pad"
          hint="How close a worker must be to check in. 100-300 m is typical (phone GPS can drift)."
        />
      ) : null}
      {bad ? <Text style={styles.noteErr}>{bad}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: r.lg,
    padding: 14,
    gap: 12,
    marginBottom: 16,
  },
  title: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  help: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19 },
  row: { flexDirection: 'row', gap: 10 },
  note: { fontFamily: font.regular, fontSize: 12 },
  noteOk: { color: colors.teal },
  noteErr: { fontFamily: font.regular, fontSize: 12, color: colors.danger },
});
