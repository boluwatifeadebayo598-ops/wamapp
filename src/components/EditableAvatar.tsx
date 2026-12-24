import React, { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { changeMyAvatar, removeMyAvatar, type AvatarResult } from '../lib/avatar';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  initials: string;
  userId?: string | null;
  /** My current picture path (profiles.avatar_url) from loadDisplayMe. */
  uri?: string | null;
  size?: number;
  /** Called after a successful change / removal so the screen can reload its profile. */
  onChanged?: (path: string | null) => void;
  /** Demo / signed-out preview: picture can't be saved. */
  disabled?: boolean;
};

/**
 * Tappable profile picture with a camera badge. Tap -> "Take photo" / "Choose from library" / "Remove photo".
 * Library uses the system photo picker (no storage permission); only "Take photo" asks for the camera.
 */
export function EditableAvatar({ initials, userId, uri, size = 88, onChanged, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localPath, setLocalPath] = useState<string | null | undefined>(undefined);
  const current = localPath !== undefined ? localPath : uri;
  const has = Boolean(current);

  const run = async (job: () => Promise<AvatarResult>) => {
    setOpen(false);
    // let the sheet close before the system picker opens (iOS refuses to present over a closing modal)
    await new Promise((r) => setTimeout(r, 350));
    setBusy(true);
    try {
      const res = await job();
      if (res.ok) {
        setLocalPath(res.path);
        onChanged?.(res.path);
      } else if (!res.cancelled && res.error) {
        Alert.alert('Profile picture', res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const onPress = () => {
    if (busy) return;
    if (disabled) {
      Alert.alert('Profile picture', 'Sign in with your work account to add a picture.');
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Change profile picture"
        style={{ width: size, height: size }}
      >
        <Avatar initials={initials} size={size} userId={userId} uri={current} />
        {busy ? (
          <View style={[styles.busy, { borderRadius: size / 2 }]}>
            <ActivityIndicator color={colors.white} />
          </View>
        ) : null}
        <View style={[styles.badge, { right: -2, bottom: -2 }]}>
          <Icon name="camera" size={15} color={colors.white} />
        </View>
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.title}>Profile picture</Text>
            <SheetRow icon="camera" label="Take photo" onPress={() => void run(() => changeMyAvatar('camera'))} />
            <SheetRow
              icon="image"
              label="Choose from library"
              onPress={() => void run(() => changeMyAvatar('library'))}
            />
            {has ? (
              <SheetRow
                icon="trash"
                label="Remove photo"
                danger
                onPress={() => void run(() => removeMyAvatar())}
              />
            ) : null}
            <Pressable style={styles.cancel} onPress={() => setOpen(false)} accessibilityRole="button">
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function SheetRow({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: 'camera' | 'image' | 'trash';
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button">
      <Icon name={icon} size={20} color={danger ? colors.danger : colors.teal} />
      <Text style={[styles.rowText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.teal,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busy: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 16,
    paddingBottom: 28,
    gap: 4,
  },
  title: { fontFamily: font.bold, fontSize: 16, color: colors.ink, marginBottom: 8, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 8 },
  rowText: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  cancel: {
    marginTop: 8,
    paddingVertical: 14,
    alignItems: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.soft,
  },
  cancelText: { fontFamily: font.semibold, fontSize: 15, color: colors.teal },
});
