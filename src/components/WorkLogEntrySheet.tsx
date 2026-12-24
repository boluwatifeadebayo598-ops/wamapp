import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Icon } from './Icon';
import { TimeWheel } from './TimeWheel';
import { MAX_DESCRIPTION, type WorkLogEntry, type WorkLogInput } from '../lib/workLog';
import { durationMinutes, format12, isHm, minutesLabel, overlaps, rangeError } from '../lib/workLogTime';
import { colors, font, radius, shadow } from '../theme/tokens';

type Props = {
  visible: boolean;
  /** null = a new entry; otherwise the entry being edited. */
  editing: WorkLogEntry | null;
  /** Suggested times for a new entry ("HH:MM"). */
  defaultStart: string;
  defaultEnd: string;
  /** The company's current time "HH:MM": the finish time cannot be later than this. */
  nowHm: string;
  /** Today's other entries, only used to warn about overlapping times. */
  todays: WorkLogEntry[];
  /** Text kept from a save that failed, so nothing typed is lost. */
  retryText?: string;
  onClose: () => void;
  onSubmit: (input: WorkLogInput) => void;
  onDelete?: () => void;
};

type Which = 'start' | 'end';

export function WorkLogEntrySheet({ visible, editing, defaultStart, defaultEnd, nowHm, todays, retryText, onClose, onSubmit, onDelete }: Props) {
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState(defaultEnd);
  const [text, setText] = useState('');
  const [open, setOpen] = useState<Which>('start');
  const [touched, setTouched] = useState(false);

  // Load the right values every time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    if (editing) {
      setStart(editing.startTime && isHm(editing.startTime) ? editing.startTime : defaultStart);
      setEnd(editing.endTime && isHm(editing.endTime) ? editing.endTime : defaultEnd);
      setText(editing.description);
    } else {
      setStart(defaultStart);
      setEnd(defaultEnd);
      setText(retryText ?? '');
    }
    setOpen('start');
    setTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editing?.id]);

  const error = rangeError(start, end, nowHm);
  const minutes = !error ? durationMinutes(start, end) : 0;
  const others = useMemo(() => todays.filter((e) => e.id !== editing?.id), [todays, editing?.id]);
  const overlap = !error && overlaps(start, end, others);
  const canSave = !error && text.trim().length > 0;

  const submit = () => {
    setTouched(true);
    if (!canSave) return;
    onSubmit({ description: text, startTime: start, endTime: end });
  };

  const tile = (which: Which, label: string, hm: string) => {
    const on = open === which;
    return (
      <Pressable
        style={[styles.tile, on && styles.tileOn]}
        onPress={() => setOpen(which)}
        accessibilityRole="button"
        accessibilityLabel={`${label} time ${format12(hm)}. Tap to change`}
      >
        <Text style={[styles.tileLabel, on && { color: colors.teal }]}>{label}</Text>
        <Text style={[styles.tileTime, on && { color: colors.teal }]}>{format12(hm)}</Text>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.titleRow}>
            <Text style={styles.title}>{editing ? 'Edit entry' : 'Log your work'}</Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={18} color={colors.muted} />
            </Pressable>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
            <Text style={styles.section}>When did you work?</Text>
            <View style={styles.tiles}>
              {tile('start', 'STARTED', start)}
              <Icon name="chevron" size={18} color={colors.muted} />
              {tile('end', 'FINISHED', end)}
            </View>

            <View style={styles.wheelCard}>
              <TimeWheel
                key={open}
                value={open === 'start' ? start : end}
                onChange={(hm) => (open === 'start' ? setStart(hm) : setEnd(hm))}
              />
            </View>

            {error ? (
              <View style={[styles.pill, styles.pillBad]}>
                <Icon name="alert" size={14} color={colors.danger} />
                <Text style={[styles.pillText, { color: colors.danger }]}>{error}</Text>
              </View>
            ) : (
              <View style={styles.pill}>
                <Icon name="clock" size={14} color={colors.teal} />
                <Text style={styles.pillText}>
                  {format12(start)} to {format12(end)} · {minutesLabel(minutes)}
                </Text>
              </View>
            )}
            {overlap ? <Text style={styles.warn}>This overlaps another entry you logged today.</Text> : null}

            <Text style={[styles.section, { marginTop: 18 }]}>What did you do?</Text>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Describe the work you did in this time"
              placeholderTextColor={colors.muted}
              multiline
              maxLength={MAX_DESCRIPTION}
              style={[styles.input, touched && !text.trim() && styles.inputBad]}
              accessibilityLabel="Work description"
              textAlignVertical="top"
            />
            <View style={styles.inputFoot}>
              <Text style={[styles.hint, touched && !text.trim() && { color: colors.danger }]}>
                {touched && !text.trim() ? 'Write what you did.' : 'Be specific so your manager understands.'}
              </Text>
              <Text style={styles.hint}>
                {text.length}/{MAX_DESCRIPTION}
              </Text>
            </View>
          </ScrollView>

          <Pressable
            onPress={submit}
            style={({ pressed }) => [styles.save, !canSave && styles.saveOff, pressed && { opacity: 0.9 }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            accessibilityLabel={editing ? 'Save changes' : 'Save to today’s log'}
          >
            <Text style={styles.saveText}>{editing ? 'Save changes' : 'Save to today’s log'}</Text>
          </Pressable>
          {editing && onDelete ? (
            <Pressable onPress={onDelete} style={styles.del} accessibilityRole="button" accessibilityLabel="Delete this entry">
              <Text style={styles.delText}>Delete this entry</Text>
            </Pressable>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(15,23,22,0.45)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
    maxHeight: '92%',
    ...shadow.card,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  title: { fontFamily: font.bold, fontSize: 20, color: colors.ink },
  close: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.segTrack, alignItems: 'center', justifyContent: 'center' },
  section: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, marginBottom: 8, marginTop: 6 },
  tiles: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  tileOn: { borderColor: colors.teal, backgroundColor: colors.soft },
  tileLabel: { fontFamily: font.semibold, fontSize: 11, letterSpacing: 0.6, color: colors.muted },
  tileTime: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 2 },
  wheelCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, marginTop: 10, paddingVertical: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: colors.soft,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 12,
  },
  pillBad: { backgroundColor: colors.rejectedBg },
  pillText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal, flexShrink: 1 },
  warn: { fontFamily: font.regular, fontSize: 12, color: '#B45309', marginTop: 6 },
  input: {
    minHeight: 110,
    maxHeight: 180,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  inputBad: { borderColor: colors.danger },
  inputFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  save: { backgroundColor: colors.teal, borderRadius: radius.lg, height: 54, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  saveOff: { opacity: 0.45 },
  saveText: { fontFamily: font.bold, fontSize: 16, color: '#fff' },
  del: { alignItems: 'center', paddingVertical: 14 },
  delText: { fontFamily: font.semibold, fontSize: 14, color: colors.danger },
});
