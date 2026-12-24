import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { swrSet } from '../utils/swrCache';
import { Button } from './Button';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { SegmentedControl } from './SegmentedControl';
import { TextField } from './TextField';
import { TimeField } from './TimeField';
import { TimeZonePicker } from './TimeZonePicker';
import { ShiftListEditor, confirmRemoveShift } from './ShiftListEditor';
import {
  addHoliday,
  assignShift,
  DEFAULT_POLICY,
  deleteHoliday,
  deleteShift,
  listHolidays,
  listPeopleForShifts,
  listShifts,
  loadPolicy,
  savePolicy,
  saveShift,
  shiftPeopleCounts,
  type PublicHoliday,
  type ShiftPerson,
} from '../lib/companyPolicy';
import {
  type DraftShift,
  DAY_LABELS,
  GRACE_CHOICES,
  isOvernight,
  isTime,
  padTime,
  parseGrace,
  shiftsProblem,
  durationLabel,
} from '../lib/schedule';
import { DEFAULT_EARLY_CHECKIN_MIN, EARLY_CHECKIN_OPTIONS } from '../lib/checkInRules';
import { colors, font, radius } from '../theme/tokens';

type Props = {
  /** Where the header's back arrow goes. */
  backHref: string;
  homeHref: string;
  replace?: boolean;
  /** CEO only: can change the company time zone (it autosaves). Others see it read-only. */
  canEditTimeZone?: boolean;
};

type Row = DraftShift & { id?: string };

/**
 * Working hours & shifts for the CEO and HR/Admin: fixed hours or shifts, any number of named shifts (rename, change
 * times, delete), grace time, working days, public holidays and who is on which shift.
 */
const SHIFTS_KEY = 'shifts.bundle';
type Bundle = {
  p: Awaited<ReturnType<typeof loadPolicy>>;
  h: Awaited<ReturnType<typeof listHolidays>>;
  s: Awaited<ReturnType<typeof listShifts>>;
  c: Awaited<ReturnType<typeof shiftPeopleCounts>>;
  pe: Awaited<ReturnType<typeof listPeopleForShifts>>;
  error?: string;
};
async function fetchBundle(): Promise<Bundle> {
  const [p, h, s, c, pe] = await Promise.all([loadPolicy(), listHolidays(), listShifts(), shiftPeopleCounts(), listPeopleForShifts()]);
  return { p, h, s, c, pe, error: p.error ?? h.error ?? s.error };
}

export function ShiftsManager({ backHref, homeHref, replace, canEditTimeZone }: Props) {
  const [live, setLive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'fixed' | 'shifts'>('fixed');
  const [start, setStart] = useState(DEFAULT_POLICY.workStart);
  const [end, setEnd] = useState(DEFAULT_POLICY.workEnd);
  const [grace, setGrace] = useState(String(DEFAULT_POLICY.graceMinutes));
  const [early, setEarly] = useState<number | null | undefined>(DEFAULT_EARLY_CHECKIN_MIN);
  const [days, setDays] = useState<number[]>(DEFAULT_POLICY.workDays);
  const [rows, setRows] = useState<Row[]>([]);
  const original = useRef<Row[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [holidays, setHolidays] = useState<PublicHoliday[]>([]);
  const [hDay, setHDay] = useState('');
  const [hName, setHName] = useState('');
  const [people, setPeople] = useState<ShiftPerson[]>([]);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<ShiftPerson | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  const apply = useCallback((b: Bundle) => {
    const { p, h, s, c, pe } = b;
    setLive(p.live);
    setError(b.error ?? null);
    setMode(p.policy.scheduleType);
    setStart(p.policy.workStart);
    setEnd(p.policy.workEnd);
    setGrace(String(p.policy.graceMinutes));
    setEarly(p.policy.earlyCheckinMinutes === undefined ? DEFAULT_EARLY_CHECKIN_MIN : p.policy.earlyCheckinMinutes);
    setDays(p.policy.workDays);
    setHolidays(h.rows);
    const list: Row[] = s.rows.map((r) => ({ id: r.id, name: r.name, start: r.start, end: r.end, grace: r.graceMinutes == null ? '' : String(r.graceMinutes) }));
    original.current = list;
    setRows(list);
    setCounts(c);
    setPeople(pe.rows);
    setDirty(false);
  }, []);

  // after Save: fetch fresh, store in the cache and show it
  const load = useCallback(async () => {
    const b = await fetchBundle();
    swrSet(SHIFTS_KEY, b);
    apply(b);
  }, [apply]);

  // Cache-first: reopening the screen paints the last schedule at once; unsaved edits are never overwritten by a refresh.
  const { loading } = useSwrFocus<Bundle>({
    key: SHIFTS_KEY,
    load: fetchBundle,
    staleMs: 30_000,
    onData: (b) => {
      if (!dirtyRef.current) apply(b);
    },
    onSoftError: (b) => {
      if (!dirtyRef.current) setError(b.error ?? null);
    },
  });

  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };

  const toggleDay = (n: number) => {
    setDays((cur) => (cur.includes(n) ? cur.filter((d) => d !== n) : [...cur, n].sort()));
    setDirty(true);
  };

  const peopleByShiftName = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of rows) if (r.id && counts[r.id] != null) out[r.name.trim().toLowerCase()] = counts[r.id];
    return out;
  }, [rows, counts]);

  const graceN = parseGrace(grace);
  const fixedProblem =
    !isTime(start) || !isTime(end) || padTime(start) === padTime(end) ? 'Use times like 08:00 and 17:00 (start and end must differ).' : null;
  const listProblem = mode === 'shifts' ? shiftsProblem(rows) : null;
  const problem =
    graceN == null ? 'Grace must be 0 to 240 minutes.' : days.length === 0 ? 'Pick at least one working day.' : fixedProblem && mode === 'fixed' ? fixedProblem : listProblem;

  const onRemove = (i: number) => {
    const r = rows[i];
    const people = r.id ? (counts[r.id] ?? 0) : 0;
    const drop = () => {
      setRows((cur) => cur.filter((_, j) => j !== i));
      setDirty(true);
    };
    if (r.id) confirmRemoveShift(r.name, people, drop);
    else drop();
  };

  const onSave = async () => {
    if (problem || graceN == null) return Alert.alert('Check the schedule', problem ?? 'Something is missing.');
    setSaving(true);
    try {
      const policy = await savePolicy({
        workStart: isTime(start) ? padTime(start) : DEFAULT_POLICY.workStart,
        workEnd: isTime(end) ? padTime(end) : DEFAULT_POLICY.workEnd,
        graceMinutes: graceN,
        workDays: days,
        scheduleType: mode,
        earlyCheckinMinutes: early,
      });
      if (!policy.ok) return Alert.alert('Could not save', policy.error ?? 'Try again.');

      // Shifts: removed ones, then renamed / changed / new ones (by id, so a rename never creates a copy).
      const keptIds = new Set(rows.filter((r) => r.id).map((r) => r.id as string));
      for (const o of original.current) {
        if (o.id && !keptIds.has(o.id)) {
          const d = await deleteShift(o.id);
          if (!d.ok) return Alert.alert('Could not delete a shift', d.error ?? 'Try again.');
        }
      }
      if (mode === 'shifts' || rows.length > 0) {
        for (const r of rows) {
          const o = original.current.find((x) => x.id === r.id);
          const changed = !o || o.name !== r.name || padTime(o.start) !== padTime(r.start) || padTime(o.end) !== padTime(r.end) || (o.grace ?? '') !== (r.grace ?? '');
          if (!changed) continue;
          const g = (r.grace ?? '').trim();
          const res = await saveShift({
            id: r.id,
            name: r.name,
            start: padTime(r.start),
            end: padTime(r.end),
            graceMinutes: g === '' ? null : Number(g),
          });
          if (!res.ok) return Alert.alert(`Could not save “${r.name}”`, res.error ?? 'Try again.');
        }
      }
      Alert.alert('Saved', 'New hours apply to check-ins from now on. Past days keep the rule they were recorded under.');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const onAddHoliday = async () => {
    const res = await addHoliday(hDay, hName);
    if (!res.ok) return Alert.alert('Could not add holiday', res.error ?? 'Try again.');
    setHDay('');
    setHName('');
    const h = await listHolidays();
    setHolidays(h.rows);
  };

  const chooseShift = async (person: ShiftPerson, shiftId: string | null) => {
    setPick(null);
    const res = await assignShift(person.id, shiftId);
    if (!res.ok) return Alert.alert('Could not change shift', res.error ?? 'Try again.');
    setPeople((cur) => cur.map((p) => (p.id === person.id ? { ...p, shiftId } : p)));
    void shiftPeopleCounts().then(setCounts);
  };

  const shiftName = (id: string | null) => (id ? (original.current.find((s) => s.id === id)?.name ?? 'Shift') : 'Company hours');
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = t ? people.filter((p) => p.name.toLowerCase().includes(t)) : people;
    return list.slice(0, 60);
  }, [people, q]);

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Working hours & shifts" href={backHref} homeHref={homeHref} replace={replace} />
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      </Screen>
    );
  }

  const assignable = original.current.filter((s) => s.id);

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Working hours & shifts" href={backHref} homeHref={homeHref} replace={replace} />
      <Text style={styles.h}>Working hours & shifts</Text>
      <Text style={styles.p}>
        One schedule for the whole organisation. A check-in after the start time plus grace is marked Late. All times are in the company time zone below.
      </Text>
      {!live ? <Text style={styles.err}>Demo mode — sign in to change company hours.</Text> : null}
      {error ? <Text style={styles.err}>{error}</Text> : null}

      <TimeZonePicker canEdit={!!canEditTimeZone} live={live} />

      <Text style={styles.section}>Do you have shift workers?</Text>
      <SegmentedControl
        value={mode}
        onChange={(v) => {
          setMode(v);
          setDirty(true);
        }}
        options={[
          { value: 'fixed', label: 'Fixed hours' },
          { value: 'shifts', label: 'Shifts' },
        ]}
        style={{ marginBottom: 14 }}
      />

      {mode === 'fixed' ? (
        <>
          <View style={styles.row2}>
            <TimeField label="Starts" value={start} onChange={touch(setStart)} />
            <TimeField label="Ends" value={end} onChange={touch(setEnd)} />
          </View>
          <Text style={styles.hint}>
            {isTime(start) && isTime(end) && padTime(start) !== padTime(end)
              ? `${durationLabel(start, end)}${isOvernight(start, end) ? ' · overnight' : ''}`
              : ' '}
          </Text>
        </>
      ) : (
        <View style={{ marginBottom: 14 }}>
          <ShiftListEditor
            shifts={rows}
            onChange={(next) => {
              setRows(next as Row[]);
              setDirty(true);
            }}
            people={peopleByShiftName}
            showGrace
            companyGrace={graceN ?? undefined}
            onRemove={onRemove}
          />
        </View>
      )}
      {mode === 'fixed' && rows.length > 0 ? (
        <Text style={styles.hint}>
          {rows.length} shift{rows.length === 1 ? '' : 's'} still exist; people already on one keep following it. Switch to Shifts to edit or delete them.
        </Text>
      ) : null}

      <Text style={styles.section}>Grace time</Text>
      <Text style={styles.hint}>Minutes after the start time before a check-in counts as Late (default 10).</Text>
      <View style={styles.chips}>
        {GRACE_CHOICES.map((g) => (
          <Pressable key={g} onPress={() => touch(setGrace)(String(g))} style={[styles.chip, graceN === g && styles.chipOn]}>
            <Text style={[styles.chipText, graceN === g && styles.chipTextOn]}>{g === 0 ? 'None' : `${g} min`}</Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Or any number of minutes"
        value={grace}
        onChangeText={(t) => touch(setGrace)(t.replace(/[^\d]/g, '').slice(0, 3))}
        keyboardType="number-pad"
        style={{ marginBottom: 12 }}
      />

      {mode === 'fixed' ? (
        <>
          <Text style={styles.section}>Early check-in</Text>
          <Text style={styles.hint}>How early can staff check in before start time? (default 1 hour)</Text>
          <View style={styles.chips}>
            {EARLY_CHECKIN_OPTIONS.map((o) => (
              <Pressable key={o.label} onPress={() => touch(setEarly)(o.value)} style={[styles.chip, early === o.value && styles.chipOn]}>
                <Text style={[styles.chipText, early === o.value && styles.chipTextOn]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Text style={styles.section}>Working days</Text>
      <View style={styles.chips}>
        {DAY_LABELS.map((l, i) => {
          const n = i + 1;
          return (
            <Pressable key={l} onPress={() => toggleDay(n)} style={[styles.chip, days.includes(n) && styles.chipOn]}>
              <Text style={[styles.chipText, days.includes(n) && styles.chipTextOn]}>{l}</Text>
            </Pressable>
          );
        })}
      </View>

      {problem && dirty ? <Text style={styles.err}>{problem}</Text> : null}
      <Button
        label={dirty ? 'Save schedule' : 'Saved'}
        loading={saving}
        disabled={!live || !dirty || !!problem}
        onPress={() => void onSave()}
        style={{ marginBottom: 28 }}
      />

      {assignable.length > 0 ? (
        <>
          <Text style={styles.section}>Who is on which shift</Text>
          <Text style={styles.hint}>Tap a person to put them on a shift. People without a shift follow the company hours. They are told when it changes.</Text>
          <TextInput
            style={styles.search}
            value={q}
            onChangeText={setQ}
            placeholder="Search people"
            placeholderTextColor={colors.muted}
          />
          <View style={styles.list}>
            {filtered.length === 0 ? <Text style={styles.empty}>No one matches.</Text> : null}
            {filtered.map((p) => (
              <Pressable key={p.id} style={styles.item} onPress={() => setPick(p)} accessibilityRole="button" accessibilityLabel={`Change shift for ${p.name}`}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{p.name}</Text>
                  <Text style={styles.itemMeta}>{p.role}</Text>
                </View>
                <View style={[styles.tag, p.shiftId ? styles.tagOn : null]}>
                  <Text style={[styles.tagText, p.shiftId ? styles.tagTextOn : null]}>{shiftName(p.shiftId)}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Text style={[styles.section, { marginTop: 14 }]}>Public holidays</Text>
      <Text style={styles.hint}>No Late or Absent on these days.</Text>
      <View style={styles.list}>
        {holidays.length === 0 ? <Text style={styles.empty}>No holidays yet.</Text> : null}
        {holidays.map((h) => (
          <View key={h.id} style={styles.item}>
            <View style={{ flex: 1 }}>
              <Text style={styles.itemName}>{h.name}</Text>
              <Text style={styles.itemMeta}>{h.day}</Text>
            </View>
            <Pressable
              onPress={() => {
                void (async () => {
                  const r = await deleteHoliday(h.id);
                  if (!r.ok) Alert.alert('Could not delete', r.error ?? 'Try again.');
                  const l = await listHolidays();
                  setHolidays(l.rows);
                })();
              }}
            >
              <Text style={styles.del}>Delete</Text>
            </Pressable>
          </View>
        ))}
      </View>
      <View style={styles.row2}>
        <TextField label="Date (YYYY-MM-DD)" value={hDay} onChangeText={setHDay} placeholder="2026-12-25" style={{ flex: 1 }} />
        <TextField label="Name" value={hName} onChangeText={setHName} placeholder="Christmas Day" style={{ flex: 1 }} />
      </View>
      <Button label="Add holiday" variant="secondary" disabled={!live || !hDay.trim() || !hName.trim()} onPress={() => void onAddHoliday()} style={{ marginBottom: 24 }} />

      <Modal visible={!!pick} transparent animationType="slide" onRequestClose={() => setPick(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPick(null)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>{pick?.name}</Text>
            <Pressable style={[styles.sheetRow, !pick?.shiftId && styles.sheetRowOn]} onPress={() => pick && void chooseShift(pick, null)}>
              <Text style={styles.sheetRowText}>Company hours (no shift)</Text>
            </Pressable>
            {assignable.map((s) => (
              <Pressable key={s.id} style={[styles.sheetRow, pick?.shiftId === s.id && styles.sheetRowOn]} onPress={() => pick && void chooseShift(pick, s.id as string)}>
                <Text style={styles.sheetRowText}>{s.name}</Text>
                <Text style={styles.itemMeta}>{padTime(s.start)} – {padTime(s.end)}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16, lineHeight: 19 },
  err: { fontFamily: font.medium, fontSize: 13, color: colors.danger, marginBottom: 10, lineHeight: 19 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginBottom: 6 },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginBottom: 10, lineHeight: 18 },
  row2: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 13, color: colors.ink },
  chipTextOn: { color: '#fff' },
  search: {
    height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface,
    paddingHorizontal: 14, fontFamily: font.regular, fontSize: 14, color: colors.ink, marginBottom: 10,
  },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, marginBottom: 12, overflow: 'hidden' },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, padding: 14 },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  itemName: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  itemMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  tag: { backgroundColor: colors.soft, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  tagOn: { backgroundColor: colors.teal },
  tagText: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  tagTextOn: { color: '#fff' },
  del: { fontFamily: font.semibold, fontSize: 13, color: colors.danger },
  backdrop: { flex: 1, backgroundColor: 'rgba(26,28,30,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 16, paddingBottom: 30, gap: 4 },
  sheetTitle: { fontFamily: font.bold, fontSize: 16, color: colors.ink, marginBottom: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 12, borderRadius: radius.md },
  sheetRowOn: { backgroundColor: colors.soft },
  sheetRowText: { fontFamily: font.medium, fontSize: 15, color: colors.ink },
});
