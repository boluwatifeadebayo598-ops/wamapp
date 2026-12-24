import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ScreenHeader } from './ScreenHeader';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { STATUS_STYLE } from './attendanceStatus';
import {
  addDays,
  fetchAttendanceRecords,
  filterAttendance,
  loadAttendanceWindow,
  type AttendanceResult,
  type AttendanceWindow,
  formatDay,
  isValidDay,
  orgTime,
  orgToday,
  type AttendanceRecord,
  type AttendanceStatus,
  absentReasonHelp,
  absentReasonLabel,
  outText,
} from '../lib/attendanceRecords';
import { getMyProfile } from '../lib/session';
import { LEADERSHIP_DEPT_ID } from '../lib/deptRows';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { TAB_KEYS } from '../lib/tabKeys';
import { markSwrDirty, swrFetch, swrPeek } from '../utils/swrCache';
import { colors, font, radius } from '../theme/tokens';
import { LoadErrorState } from './LoadErrorState';
import { useOrgTimeZone } from '../hooks/useOrgTimeZone';
import { offsetLabel, zoneCity } from '../lib/orgTime';
import { csvFileName, toCsv } from '../lib/csvFormat';
import { shareCsv } from '../lib/csvExport';

const INVALID_RANGE = 'Use dates like 2026-10-02 (from ≤ to, today at the latest, at most 93 days).';

type Preset = 'today' | '7' | '30' | 'custom';
type StatusFilter = 'all' | AttendanceStatus | 'early';


type Props = {
  /** Role Home to go back to, e.g. "/(ceo)/home" (only used when there is no screen to go back to) */
  homeHref: string;
  /**
   * 'me' = only my own days; 'dept' = one department's people (deptId); 'team' = the people in my scope except me
   * (HOD flat list). Omitted = old behaviour (everyone in scope).
   */
  scope?: 'me' | 'dept' | 'team';
  deptId?: string | null;
  title?: string;
  /** Shows a "My attendance" row at the top that opens this route (HOD). */
  myAttendanceHref?: string;
};

type Item =
  | { type: 'header'; key: string; day: string; dayName: string }
  | { type: 'row'; key: string; rec: AttendanceRecord };

export function AttendanceRecordsScreen({ homeHref, scope, deptId, title, myAttendanceHref }: Props) {
  const router = useRouter();
  // Back returns to the screen the user came from (department list, Home, Team…); Home only if there is no history.
  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(homeHref as never);
  }, [router, homeHref]);
  const [role, setRole] = useState<string>('worker');
  const [me, setMe] = useState<{ deptId: string | null; branchId: string | null } | null>(null);
  const [preset, setPreset] = useState<Preset>('7');
  const tz = useOrgTimeZone();
  const today = orgToday(tz);
  const [customFrom, setCustomFrom] = useState(addDays(today, -13));
  const [customTo, setCustomTo] = useState(today);
  const [search, setSearch] = useState('');
  const [person, setPerson] = useState<{ id: string; name: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  // The ONE 30-day fetch (prefetched after login / on Home). Every toggle below is a pure client-side cut of it,
  // so Today / 7 days / 30 days / Pick dates / person / search / status switch on the same frame, with no spinner.
  const [win, setWin] = useState<AttendanceWindow | null>(null);
  // Only used when the local copy cannot answer (dates older than 30 days, or a huge company where the window was truncated).
  const [extra, setExtra] = useState<{ key: string; res: AttendanceResult } | null>(null);
  const [extraBusy, setExtraBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(0);
  const extraReq = useRef(0);

  useEffect(() => {
    void getMyProfile().then((p) => {
      if (p?.role) setRole(p.role);
      if (p) setMe({ deptId: (p as { dept_id?: string | null }).dept_id ?? null, branchId: (p as { branch_id?: string | null }).branch_id ?? null });
    });
  }, []);
  const manager = role !== 'worker' && scope !== 'me';

  const { loading } = useSwrFocus<AttendanceWindow>({
    key: TAB_KEYS.attendanceWindow,
    load: loadAttendanceWindow,
    staleMs: 60_000,
    tick,
    onData: (data) => {
      setWin(data);
      setRefreshing(false);
    },
    onSoftError: (data) => {
      setRefreshing(false);
      setWin((cur) => (cur && cur.records.length ? { ...cur, error: data.error } : data));
    },
  });

  const range = useMemo(() => {
    if (preset === 'today') return { from: today, to: today, valid: true };
    if (preset === '7') return { from: addDays(today, -6), to: today, valid: true };
    if (preset === '30') return { from: addDays(today, -29), to: today, valid: true };
    const valid =
      isValidDay(customFrom) &&
      isValidDay(customTo) &&
      customFrom <= customTo &&
      customTo <= today &&
      customTo <= addDays(customFrom, 92);
    return { from: customFrom, to: customTo, valid };
  }, [preset, customFrom, customTo, today]);

  const trimmedSearch = manager ? search.trim() : '';
  const winFrom = win?.from ?? addDays(today, -29);
  const winTruncated = Boolean(win?.truncated);
  const needServer =
    range.valid && (range.from < winFrom || (winTruncated && (Boolean(person) || trimmedSearch.length > 0)));
  const extraKey = `${range.from}|${range.to}|${person?.id ?? ''}|${trimmedSearch.toLowerCase()}`;

  // Fallback fetch (rare). The previous list stays on screen while it runs; cached answers paint at once.
  useEffect(() => {
    if (!needServer) return;
    const id = ++extraReq.current;
    const q = { from: range.from, to: range.to, personId: person?.id ?? null, search: trimmedSearch };
    const k = `att.x.${extraKey}`;
    const hit = swrPeek<AttendanceResult>(k, 60_000);
    if (hit) setExtra({ key: extraKey, res: hit.value });
    if (hit?.fresh) return;
    setExtraBusy(true);
    const t = setTimeout(() => {
      void swrFetch(k, () => fetchAttendanceRecords(q)).then((res) => {
        if (id !== extraReq.current) return;
        setExtraBusy(false);
        setExtra({ key: extraKey, res });
      });
    }, trimmedSearch ? 300 : 0);
    return () => clearTimeout(t);
  }, [needServer, extraKey, range.from, range.to, person?.id, trimmedSearch, tick]);

  const local = useMemo(
    () =>
      range.valid && win
        ? filterAttendance(win.records, { from: range.from, to: range.to, personId: person?.id, search: trimmedSearch })
        : [],
    [win, range.valid, range.from, range.to, person?.id, trimmedSearch],
  );
  const serverAnswer = needServer && extra && extra.key === extraKey ? extra.res : null;
  const unscoped = serverAnswer && !serverAnswer.error ? serverAnswer.records : local;
  const records = useMemo(() => {
    if (scope === 'me') return unscoped.filter((r) => r.isSelf);
    if (scope === 'dept') {
      // "Leadership & Admin" (the Team tab's group for people with no department): records with no dept_id.
      if (deptId === LEADERSHIP_DEPT_ID) return unscoped.filter((r) => !r.deptId);
      return unscoped.filter((r) => !!deptId && r.deptId === deptId);
    }
    if (scope === 'team') {
      // HOD flat list. The server (attendance_records -> profile_covers, SQL 035) returns everyone with the HOD's dept_id
      // in ANY branch; the Team tab limits an HOD to their own branch, so do the same here.
      return unscoped.filter(
        (r) =>
          !r.isSelf &&
          (!me?.deptId || r.deptId === me.deptId) &&
          (!me?.branchId || !r.branchId || r.branchId === me.branchId),
      );
    }
    return unscoped;
  }, [unscoped, scope, deptId, me]);
  const truncated = Boolean(serverAnswer?.truncated) || (winTruncated && !needServer && records.length > 0);
  const error = serverAnswer?.error ?? win?.error ?? null;
  const updating = refreshing || extraBusy;

  const visible = useMemo(() => {
    if (statusFilter === 'all') return records;
    if (statusFilter === 'early') return records.filter((r) => r.earlyOut);
    return records.filter((r) => r.status === statusFilter);
  }, [records, statusFilter]);

  const counts = useMemo(() => {
    const c = { on_time: 0, late: 0, absent: 0, early: 0 };
    for (const r of records) {
      if (r.status === 'on_time') c.on_time += 1;
      else if (r.status === 'late') c.late += 1;
      else if (r.status === 'absent') c.absent += 1;
      if (r.earlyOut) c.early += 1;
    }
    return c;
  }, [records]);

  const reload = useCallback(() => {
    setRefreshing(true);
    markSwrDirty();
    setTick((t) => t + 1);
  }, []);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    let last = '';
    for (const r of visible) {
      if (r.day !== last) {
        last = r.day;
        out.push({ type: 'header', key: `h-${r.day}`, day: r.day, dayName: r.dayName });
      }
      out.push({ type: 'row', key: `${r.day}-${r.userId}`, rec: r });
    }
    return out;
  }, [visible]);

  const multiPerson = manager && !person;

  // Export what is on screen (same period, person, search and status filter) for HR / payroll.
  const exportCsv = useCallback(async () => {
    const csv = toCsv(
      [
        { header: 'Date', value: (r: AttendanceRecord) => r.day },
        { header: 'Name', value: (r) => r.name },
        { header: 'Role', value: (r) => r.role },
        { header: 'Branch', value: (r) => r.branchName },
        { header: 'Status', value: (r) => STATUS_STYLE[r.status]?.label ?? r.status },
        { header: 'Check-in', value: (r) => (r.firstIn ? orgTime(r.firstIn) : '') },
        { header: 'Check-out', value: (r) => (r.lastOut ? orgTime(r.lastOut) : '') },
        { header: 'Minutes late', value: (r) => (r.lateMinutes && r.lateMinutes > 0 ? r.lateMinutes : '') },
        { header: 'Note', value: (r) => [r.holidayName ?? absentReasonLabel(r.status, r.absentReason) ?? (r.earlyOut ? 'Left early' : ''), r.weakGps ? 'Weak GPS signal' : ''].filter(Boolean).join('; ') },
      ],
      visible,
    );
    await shareCsv(csvFileName('attendance', range.from, 'to', range.to), csv);
  }, [visible, range.from, range.to]);

  const header = (
    <View>
      <ScreenHeader
        title={title ?? (scope === 'me' ? 'My attendance' : 'Attendance')}
        onBack={goBack}
        right={
          manager && visible.length > 0 ? (
            <Pressable onPress={() => void exportCsv()} accessibilityRole="button" accessibilityLabel="Export attendance to a spreadsheet" hitSlop={8}>
              <Text style={{ fontFamily: font.semibold, fontSize: 14, color: colors.teal }}>Export</Text>
            </Pressable>
          ) : undefined
        }
      />
      {myAttendanceHref ? (
        <Pressable
          onPress={() => router.push(myAttendanceHref as never)}
          style={styles.myRow}
          accessibilityRole="button"
          accessibilityLabel="My attendance"
        >
          <Icon name="calendar" size={18} color={colors.teal} />
          <Text style={styles.myRowText}>My attendance</Text>
          <Icon name="chevron" size={18} color={colors.muted} />
        </Pressable>
      ) : null}
      <Text style={styles.sub}>
        {scope === 'dept' || scope === 'team'
          ? 'Workers in this department'
          : manager
          ? role === 'ceo' || role === 'national'
            ? 'You and everyone in your organisation'
            : 'You and the people in your scope'
          : 'Your clock-in and clock-out history'}
        {` · ${zoneCity(tz)} time (${offsetLabel(tz)}) · company working hours (start + grace) apply`}
      </Text>

      <View style={styles.chips}>
        {(
          [
            ['today', 'Today'],
            ['7', '7 days'],
            ['30', '30 days'],
            ['custom', 'Pick dates'],
          ] as [Preset, string][]
        ).map(([k, label]) => (
          <Pressable
            key={k}
            style={[styles.chip, preset === k && styles.chipOn]}
            onPress={() => setPreset(k)}
          >
            <Text style={[styles.chipText, preset === k && styles.chipTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {preset === 'custom' ? (
        <View style={styles.dateRow}>
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>From</Text>
            <TextInput
              style={styles.dateInput}
              value={customFrom}
              onChangeText={setCustomFrom}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
          </View>
          <View style={styles.dateField}>
            <Text style={styles.dateLabel}>To</Text>
            <TextInput
              style={styles.dateInput}
              value={customTo}
              onChangeText={setCustomTo}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
          </View>
        </View>
      ) : null}

      {manager ? (
        <View style={styles.searchWrap}>
          <Icon name="search" size={16} color={colors.muted} />
          <TextInput
            style={styles.search}
            placeholder="Search a person by name"
            placeholderTextColor={colors.muted}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
          />
          {search ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="close" size={16} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {person ? (
        <Pressable style={styles.personChip} onPress={() => setPerson(null)}>
          <Text style={styles.personChipText}>Only {person.name}</Text>
          <Icon name="close" size={14} color={colors.teal} />
        </Pressable>
      ) : null}

      <View style={styles.summary}>
        {(
          [
            ['on_time', 'On time', counts.on_time, colors.success],
            ['late', 'Late', counts.late, '#B45309'],
            ['absent', 'Absent', counts.absent, colors.danger],
            ['early', 'Early out', counts.early, colors.muted],
          ] as [StatusFilter, string, number, string][]
        ).map(([k, label, n, color]) => (
          <Pressable
            key={k}
            style={[styles.sumCard, statusFilter === k && styles.sumCardOn]}
            onPress={() => setStatusFilter((cur) => (cur === k ? 'all' : k))}
          >
            <Text style={[styles.sumNum, { color }]}>{n}</Text>
            <Text style={styles.sumLabel}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.statusRow}>
        <Text style={styles.cacheHint}>
          {updating ? 'Updating…' : 'Up to date'}
        </Text>
        <Pressable onPress={reload} hitSlop={8}>
          <Text style={styles.refresh}>Refresh</Text>
        </Pressable>
      </View>

      {!range.valid ? <Text style={styles.error}>{INVALID_RANGE}</Text> : null}
      {range.valid ? (
        <LoadErrorState
          error={error}
          onRetry={reload}
          hasData={records.length > 0 || Boolean(win && win.records.length)}
          title="Attendance couldn’t load"
        />
      ) : null}
      {truncated ? (
        <Text style={styles.error}>Showing the first {records.length} records — narrow the dates or search a person.</Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <FlatList
        data={items}
        keyExtractor={(it) => it.key}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={20}
        windowSize={9}
        ListEmptyComponent={
          loading && !win ? (
            <ActivityIndicator color={colors.teal} style={{ marginTop: 28 }} />
          ) : error && records.length === 0 ? null : (
            <View style={styles.empty}>
              {statusFilter === 'all' && !trimmedSearch && !person ? (
                <>
                  <Text style={styles.emptyTitle}>No attendance yet</Text>
                  <Text style={styles.emptyBody}>
                    {scope === 'me' || !manager
                      ? 'Your check-ins and check-outs will show here once you clock in.'
                      : 'Check-ins and check-outs will show here as soon as people clock in.'}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.emptyTitle}>No records</Text>
                  <Text style={styles.emptyBody}>
                    Nothing matches these dates / filters. Weekends only appear if someone clocked in.
                  </Text>
                </>
              )}
            </View>
          )
        }
        renderItem={({ item }) => {
          if (item.type === 'header') {
            return (
              <Text style={styles.dayHeader}>
                {item.dayName} · {formatDay(item.day)}
              </Text>
            );
          }
          const r = item.rec;
          const st = STATUS_STYLE[r.status];
          return (
            <Pressable
              style={styles.row}
              disabled={!multiPerson || r.isSelf}
              onPress={() => setPerson({ id: r.userId, name: r.name })}
            >
              {manager ? <Avatar initials={r.initials} userId={r.userId} size={36} /> : null}
              <View style={{ flex: 1 }}>
                {manager ? (
                  <Text style={styles.name} numberOfLines={1}>
                    {r.isSelf ? 'You' : r.name}
                    <Text style={styles.meta}>
                      {'  '}
                      {r.jobTitle || r.role}
                      {r.branchName ? ` · ${r.branchName}` : ''}
                    </Text>
                  </Text>
                ) : (
                  <Text style={styles.name}>{r.dayName}</Text>
                )}
                <Text style={styles.times}>
                  In {orgTime(r.firstIn)}  ·  Out {outText(r, orgTime)}
                  {r.earlyOut ? '  ·  ' : ''}
                  {r.earlyOut ? <Text style={styles.early}>Early out</Text> : null}
                  {r.lateMinutes && (r.status === 'late' || r.status === 'excused') ? `  ·  ${r.lateMinutes} min late` : ''}
                  {r.status === 'holiday' && r.holidayName ? `  ·  ${r.holidayName}` : ''}
                </Text>
                {r.weakGps ? (
                  <Text style={styles.weak} accessibilityLabel="Checked in with a weak GPS signal. The phone could not tell exactly where the person was, but it could have been at the branch.">
                    Weak GPS signal
                  </Text>
                ) : null}
                {absentReasonLabel(r.status, r.absentReason) ? (
                  <Text
                    style={styles.reason}
                    accessibilityLabel={`${absentReasonLabel(r.status, r.absentReason)}. ${absentReasonHelp(r.status, r.absentReason)}`}
                  >
                    {absentReasonLabel(r.status, r.absentReason)}
                  </Text>
                ) : null}
              </View>
              <View style={[styles.pill, { backgroundColor: st.bg }]}>
                <Text style={[styles.pillText, { color: st.fg }]}>{st.label}</Text>
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  myRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 8,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  myRowText: { flex: 1, fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  sub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginBottom: 12, lineHeight: 17 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 13, color: colors.ink },
  chipTextOn: { color: '#fff' },
  dateRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  dateField: { flex: 1 },
  dateLabel: { fontFamily: font.medium, fontSize: 11, color: colors.muted, marginBottom: 4 },
  dateInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.ink,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  search: { flex: 1, paddingVertical: 11, fontFamily: font.regular, fontSize: 14, color: colors.ink },
  personChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.soft,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 10,
  },
  personChipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  summary: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  sumCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 10,
    alignItems: 'center',
  },
  sumCardOn: { borderColor: colors.teal, backgroundColor: colors.soft },
  sumNum: { fontFamily: font.bold, fontSize: 20 },
  sumLabel: { fontFamily: font.medium, fontSize: 10, color: colors.muted, marginTop: 2 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  weak: { marginTop: 3, fontFamily: font.semibold, fontSize: 11.5, color: '#8A5A00' },
  cacheHint: { fontFamily: font.regular, fontSize: 11, color: colors.muted },
  refresh: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  error: { fontFamily: font.regular, fontSize: 12, color: colors.danger, marginVertical: 6, lineHeight: 17 },
  dayHeader: {
    fontFamily: font.semibold,
    fontSize: 12,
    color: colors.muted,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 14,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 6,
  },
  name: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 11, color: colors.muted },
  times: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 3 },
  early: { fontFamily: font.semibold, color: '#B45309' },
  reason: { fontFamily: font.semibold, fontSize: 12, color: colors.danger, marginTop: 2 },
  pill: { borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: font.semibold, fontSize: 11 },
  empty: { paddingVertical: 36, alignItems: 'center', paddingHorizontal: 24 },
  emptyTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6, lineHeight: 18 },
});
