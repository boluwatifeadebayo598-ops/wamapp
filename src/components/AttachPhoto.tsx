import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './Icon';
import { pickTicketPhoto, takeTicketPhoto, type PickedPhoto } from '../lib/ticketPhoto';
import { colors, font, radius } from '../theme/tokens';

/**
 * "Attach image" control: opens the photo library (or the camera), shows a thumbnail with a Remove button.
 * Controlled: the parent keeps the picked photo and uploads it on submit.
 */
export function AttachPhoto({
  photo,
  onChange,
  disabled,
  label = 'Attach image',
}: {
  photo: PickedPhoto | null;
  onChange: (p: PickedPhoto | null) => void;
  disabled?: boolean;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  const run = async (fn: typeof pickTicketPhoto) => {
    if (busy || disabled) return;
    setBusy(true);
    try {
      const res = await fn();
      if (res.error) Alert.alert('Photo', res.error);
      else if (res.photo) onChange(res.photo);
    } finally {
      setBusy(false);
    }
  };

  const choose = () => {
    if (Platform.OS === 'web') return void run(pickTicketPhoto);
    Alert.alert('Attach image', undefined, [
      { text: 'Photo library', onPress: () => void run(pickTicketPhoto) },
      { text: 'Take photo', onPress: () => void run(takeTicketPhoto) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  if (photo) {
    return (
      <View style={styles.preview}>
        <Image source={{ uri: photo.uri }} style={styles.thumb} accessibilityLabel="Attached photo" />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>Photo attached</Text>
          <Text style={styles.meta}>Uploads when you submit</Text>
        </View>
        <Pressable onPress={() => onChange(null)} disabled={disabled} accessibilityRole="button" accessibilityLabel="Remove photo" hitSlop={8} style={styles.remove}>
          <Icon name="close" size={16} color={colors.danger} />
          <Text style={styles.removeText}>Remove</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable onPress={choose} disabled={busy || disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.8 }]}>
      <View style={styles.icon}>
        {busy ? <ActivityIndicator color={colors.teal} /> : <Icon name="image" size={18} color={colors.teal} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{label}</Text>
        <Text style={styles.meta}>Optional · from your photo library or camera</Text>
      </View>
      <Icon name="plus" size={18} color={colors.teal} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.soft, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', marginBottom: 12 },
  icon: { width: 40, height: 40, borderRadius: 10, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.soft, borderRadius: radius.md, padding: 10, marginBottom: 12 },
  thumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: colors.line },
  name: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 8 },
  removeText: { fontFamily: font.semibold, fontSize: 12, color: colors.danger },
});
