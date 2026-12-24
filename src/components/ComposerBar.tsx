import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, font, radius, shadow } from '../theme/tokens';
import { alertPickError, pickDocument, pickMedia, type PickedMedia } from '../utils/mediaPicker';
import { Icon, type IconName } from './Icon';
import { VoiceRecorderBar } from './VoiceRecorderBar';
import type { VoiceResult } from '../hooks/useVoiceRecorder';

type Props = {
  value: string;
  onChangeText: (t: string) => void;
  onSend: () => void;
  /** Photos, videos (library or camera) and documents the person picked: the screen shows the full-screen preview. */
  onPicked?: (items: PickedMedia[], source: 'library' | 'camera' | 'document') => void;
  placeholder?: string;
  sending?: boolean;
  /** When provided, an empty composer shows a hold-to-record mic instead of Send. */
  onSendVoice?: (voice: VoiceResult) => void;
  /** Chat v2: extra items in the attach sheet (Poll, Send later ...). Run after the sheet has closed. */
  extraOptions?: { key: string; label: string; icon: IconName; bg?: string; onPress: () => void }[];
  /** Chat v2: long-press the Send button (schedule). */
  onLongPressSend?: () => void;
  /** Chat v2: text on the send button ("Save" while editing). */
  sendLabel?: string;
};

type SheetOption = {
  key: string;
  label: string;
  icon: IconName;
  bg: string;
  onPress: () => void;
};

export function ComposerBar({
  value,
  onChangeText,
  onSend,
  onPicked,
  placeholder = 'Message…',
  sending,
  onSendVoice,
  extraOptions,
  onLongPressSend,
  sendLabel = 'Send',
}: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [picking, setPicking] = useState(false);
  const pending = useRef<null | (() => void)>(null);
  const showMic = !!onSendVoice && !value.trim();

  /**
   * Root cause of "Photos / Document / Video do nothing": the picker was opened in the same tick the attach sheet
   * (a native Modal) was closing. iOS refuses to present a second native screen while the first is still dismissing, and
   * Android drops the result. Camera only worked because it awaited a permission call first, which accidentally gave the
   * sheet time to close. Now the picker is launched only after the sheet has really gone.
   */
  const runPending = () => {
    const fn = pending.current;
    pending.current = null;
    if (fn) fn();
  };
  const closeThen = (fn: () => void) => {
    pending.current = fn;
    setSheetOpen(false);
    // iOS reports the end of the dismissal through Modal.onDismiss; this timer is the safety net (and the Android path).
    setTimeout(runPending, Platform.OS === 'ios' ? 900 : 350);
  };

  const finish = (res: { items: PickedMedia[]; error?: string }, source: 'library' | 'camera' | 'document', errTitle: string) => {
    setPicking(false);
    if (res.error) return alertPickError(errTitle, res.error);
    if (res.items.length) onPicked?.(res.items, source);
  };

  const addPicked = (kind: 'image' | 'video', source: 'library' | 'camera') =>
    closeThen(() => {
      setPicking(true);
      void pickMedia(kind, source).then((res) =>
        finish(res, source, source === 'camera' ? 'Camera' : kind === 'video' ? 'Video' : 'Photos'),
      );
    });

  const addDocument = () =>
    closeThen(() => {
      setPicking(true);
      void pickDocument().then((res) => finish(res, 'document', 'Document'));
    });

  const baseOptions: SheetOption[] = [
    { key: 'photos', label: 'Photos', icon: 'image', bg: '#E8F3F0', onPress: () => addPicked('image', 'library') },
    { key: 'camera', label: 'Camera', icon: 'camera', bg: '#EEE8FA', onPress: () => addPicked('image', 'camera') },
    { key: 'document', label: 'Document', icon: 'file', bg: '#F5EDD8', onPress: addDocument },
    { key: 'video', label: 'Video', icon: 'videocam', bg: '#FFEDD5', onPress: () => addPicked('video', 'library') },
  ];
  const options: SheetOption[] = [
    ...baseOptions,
    ...(extraOptions ?? []).map((x) => ({ key: x.key, label: x.label, icon: x.icon, bg: x.bg ?? '#E8F3F0', onPress: () => closeThen(x.onPress) })),
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          onPress={() => setSheetOpen(true)}
          hitSlop={8}
          style={styles.plusBtn}
          accessibilityLabel="Attach"
          disabled={picking}
        >
          {picking ? <ActivityIndicator size="small" color={colors.teal} /> : <Icon name="plus" size={22} color={colors.teal} />}
        </Pressable>
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          value={value}
          onChangeText={onChangeText}
          editable={!recording}
          multiline
        />
        {showMic || recording ? (
          <VoiceRecorderBar
            onRecorded={(v) => onSendVoice?.(v)}
            disabled={sending}
            onActiveChange={setRecording}
          />
        ) : (
          <Pressable
            onPress={onSend}
            onLongPress={onLongPressSend}
            delayLongPress={450}
            style={[styles.send, sending && styles.sendDisabled]}
            accessibilityLabel="Send"
            disabled={sending}
          >
            {sendLabel === 'Send' ? <Icon name="send" size={17} color="#fff" /> : <Text style={styles.sendText}>{sendLabel}</Text>}
          </Pressable>
        )}
      </View>

      <Modal
        visible={sheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetOpen(false)}
        onDismiss={runPending}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setSheetOpen(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Attach</Text>
            <View style={styles.grid}>
              {options.map((opt) => (
                <Pressable
                  key={opt.key}
                  style={styles.gridItem}
                  onPress={opt.onPress}
                  accessibilityLabel={opt.label}
                >
                  <View style={[styles.circle, { backgroundColor: opt.bg }]}>
                    <Icon name={opt.icon} size={24} color={colors.tealDark} />
                  </View>
                  <Text style={styles.gridLabel}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.cancelBtn} onPress={() => setSheetOpen(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  // Floating, rounded composer: sits on the page background like a card instead of a bar glued to the bottom.
  wrap: {
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 6,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  plusBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    maxHeight: 110,
    minHeight: 36,
    backgroundColor: 'transparent',
    paddingHorizontal: 6,
    paddingTop: Platform.OS === 'ios' ? 9 : 6,
    paddingBottom: Platform.OS === 'ios' ? 9 : 6,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.ink,
  },
  send: {
    backgroundColor: colors.teal,
    borderRadius: radius.full,
    minWidth: 36,
    height: 36,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.55 },
  sendText: { color: '#fff', fontFamily: font.semibold, fontSize: 13 },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(26,28,30,0.35)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    ...shadow.card,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    marginBottom: 12,
  },
  sheetTitle: {
    fontFamily: font.semibold,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 16,
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 18,
    paddingHorizontal: 4,
  },
  gridItem: {
    width: '30%',
    alignItems: 'center',
    gap: 8,
  },
  circle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridLabel: {
    fontFamily: font.medium,
    fontSize: 12,
    color: colors.ink,
    textAlign: 'center',
    lineHeight: 16,
  },
  cancelBtn: {
    marginTop: 20,
    backgroundColor: colors.bg,
    borderRadius: radius.full,
    paddingVertical: 14,
    alignItems: 'center',
  },
  cancelText: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
});
