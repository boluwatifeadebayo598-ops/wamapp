import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Sheet, SheetRow } from './ui';
import { MUTE_CHOICES, muteLabel, setMute, type MuteMode } from '../../lib/chatV2';

/** Mute a chat: 1 hour, 8 hours, 24 hours or until I turn it back on. The database stores it (and stops the notifications). */
export function MuteSheet({
  channelId,
  title,
  mutedUntil,
  visible,
  onClose,
  onChanged,
}: {
  channelId: string;
  title?: string;
  mutedUntil?: string | null;
  visible: boolean;
  onClose: () => void;
  onChanged: (mutedUntil: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const current = muteLabel(mutedUntil);

  const apply = async (mode: MuteMode) => {
    if (busy) return;
    setBusy(true);
    try {
      const until = await setMute(channelId, mode);
      onChanged(until ?? null);
      onClose();
    } catch (e) {
      Alert.alert('Could not change notifications', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={title ? `Mute “${title}”` : 'Mute notifications'}>
      {current ? <SheetRow icon="notifications-outline" label="Turn notifications back on" sub={current} onPress={() => void apply('off')} disabled={busy} /> : null}
      {MUTE_CHOICES.map((c) => (
        <SheetRow key={c.mode} icon={c.mode === 'forever' ? 'notifications-off-outline' : 'time-outline'} label={c.label} onPress={() => void apply(c.mode)} disabled={busy} />
      ))}
    </Sheet>
  );
}
