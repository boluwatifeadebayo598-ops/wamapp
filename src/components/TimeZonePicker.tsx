import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { TIME_ZONES } from '../lib/timezones';
import {
  deviceTimeZone,
  normalizeTimeZone,
  offsetLabel,
  orgClock12,
  zoneCity,
  zoneMatches,
  zonePretty,
} from '../lib/orgTime';
import { refreshOrgTimeZone, saveOrgTimeZone } from '../lib/orgTimeSync';
import { useOrgTimeZone } from '../hooks/useOrgTimeZone';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  /** CEO = can change it (autosaves on pick). Everyone else sees the zone, read-only. */
  canEdit: boolean;
  /** Demo / signed-out: shown, not editable. */
  live: boolean;
};

type Phase = { kind: 'idle' } | { kind: 'saving'; tz: string } | { kind: 'saved'; tz: string } | { kind: 'error'; message: string };

/**
 * Company time zone (SQL 063) for the Working hours screen. The current zone is always shown clearly; the CEO taps it to
 * open a searchable list of IANA zones, and the choice is saved the moment it is picked (no extra Save button).
 */
export function TimeZonePicker({ canEdit, live }: Props) {
  const tz = useOrgTimeZone();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const device = useMemo(() => deviceTimeZone(), []);

  useEffect(() => {
    void refreshOrgTimeZone();
    return () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    };
  }, []);

  const all = useMemo(() => {
    const set = new Set<string>(TIME_ZONES);
    set.add(tz);
    set.add(device);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [tz, device]);

  const list = useMemo(() => {
    const now = Date.now();
    const t = q.trim();
    if (t) return all.filter((z) => zoneMatches(z, t, now)).slice(0, 80);
    // empty search: the company zone and the phone's zone first, then everything
    const top = [tz, device].filter((z, i, a) => a.indexOf(z) === i);
    return [...top, ...all.filter((z) => !top.includes(z))];
  }, [all, q, tz, device]);

  const pick = async (z: string) => {
    setOpen(false);
    setQ('');
    if (normalizeTimeZone(z) === tz) return;
    setPhase({ kind: 'saving', tz: z });
    const res = await saveOrgTimeZone(z);
    if (!res.ok) {
      setPhase({ kind: 'error', message: res.error ?? 'Could not save the time zone. Try again.' });
      return;
    }
    setPhase({ kind: 'saved', tz: res.timezone ?? z });
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setPhase({ kind: 'idle' }), 4000);
  };

  const now = Date.now();
  const status =
    phase.kind === 'saving'
      ? `Saving ${phase.tz}…`
      : phase.kind === 'saved'
        ? 'Saved. Attendance days, Late and Absent now follow this time zone.'
        : phase.kind === 'error'
          ? phase.message
          : null;
  const suggest = canEdit && live && device !== tz && phase.kind !== 'saving';
  const editable = canEdit && live;

  return (
    <View style={styles.wrap}>
      <Text style={styles.section}>Time zone</Text>
      <Pressable
        style={[styles.card, !editable && styles.cardRo]}
        disabled={!editable}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Company time zone ${tz}${editable ? '. Tap to change' : ''}`}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.zone}>{tz}</Text>
          <Text style={styles.meta}>
            {zoneCity(tz)} time · {offsetLabel(tz, now)} · now {orgClock12(now, tz)}
          </Text>
        </View>
        {editable ? <Text style={styles.change}>Change</Text> : null}
      </Pressable>
      <Text style={styles.hint}>
        Working hours, shifts, Late / Absent, holidays and reports all use the company time zone, wherever people are.
        {canEdit ? '' : ' Only the CEO can change it.'}
      </Text>
      {suggest ? (
        <Pressable style={styles.suggest} onPress={() => void pick(device)} accessibilityRole="button" accessibilityLabel={`Use ${device}`}>
          <Text style={styles.suggestText}>
            This phone is in {device} ({offsetLabel(device, now)}). <Text style={styles.suggestAct}>Use it for the company</Text>
          </Text>
        </Pressable>
      ) : null}
      {status ? <Text style={[styles.status, phase.kind === 'error' && styles.statusErr]}>{status}</Text> : null}

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView style={styles.modal} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.mHead}>
            <Text style={styles.mTitle}>Company time zone</Text>
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={styles.change}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            style={styles.search}
            value={q}
            onChangeText={setQ}
            placeholder="Search: Lagos, New York, Kolkata, UTC+5…"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            clearButtonMode="while-editing"
          />
          <FlatList
            data={list}
            keyExtractor={(z) => z}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            ListEmptyComponent={<Text style={styles.empty}>No time zone matches “{q.trim()}”.</Text>}
            renderItem={({ item }) => {
              const on = item === tz;
              return (
                <Pressable style={[styles.row, on && styles.rowOn]} onPress={() => void pick(item)} accessibilityRole="button" accessibilityLabel={item}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName}>{zoneCity(item)}</Text>
                    <Text style={styles.rowMeta}>
                      {zonePretty(item)} · {offsetLabel(item, now)}
                      {item === device && item !== tz ? ' · this phone' : ''}
                    </Text>
                  </View>
                  {on ? <Text style={styles.cur}>Current</Text> : <Text style={styles.time}>{orgClock12(now, item)}</Text>}
                </Pressable>
              );
            }}
          />
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 14 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginBottom: 6 },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.teal, paddingHorizontal: 14, paddingVertical: 12,
  },
  cardRo: { borderColor: colors.line },
  zone: { fontFamily: font.bold, fontSize: 17, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  change: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 8, lineHeight: 18 },
  suggest: { marginTop: 8, backgroundColor: colors.soft, borderRadius: radius.md, padding: 10 },
  suggestText: { fontFamily: font.regular, fontSize: 12, color: colors.ink, lineHeight: 18 },
  suggestAct: { fontFamily: font.semibold, color: colors.teal },
  status: { fontFamily: font.medium, fontSize: 12, color: colors.success, marginTop: 8, lineHeight: 18 },
  statusErr: { color: colors.danger },
  modal: { flex: 1, backgroundColor: colors.bg, paddingTop: Platform.OS === 'ios' ? 54 : 28 },
  mHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 10 },
  mTitle: { fontFamily: font.bold, fontSize: 18, color: colors.ink },
  search: {
    height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface,
    paddingHorizontal: 14, fontFamily: font.regular, fontSize: 14, color: colors.ink, marginHorizontal: 16, marginBottom: 8,
  },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, padding: 16 },
  row: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line,
  },
  rowOn: { backgroundColor: colors.soft },
  rowName: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  rowMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  cur: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  time: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
});
