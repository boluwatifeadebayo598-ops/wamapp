import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { ListSkeleton } from './ListSkeleton';
import { LoadErrorState } from './LoadErrorState';
import { SegmentedControl } from './SegmentedControl';
import { WorkLogEntrySheet } from './WorkLogEntrySheet';
import { WorkLogMessageSheet } from './WorkLogMessageSheet';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { useOrgTimeZone } from '../hooks/useOrgTimeZone';
import { addDays, formatDay, orgClock12, orgTime, orgToday } from '../lib/orgTime';
import { getMyProfile } from '../lib/session';
import { csvFileName, toCsv } from '../lib/csvFormat';
import { shareCsv } from '../lib/csvExport';
import { markSwrDirty } from '../utils/swrCache';
import {
  RANGE_DAYS,
  addWorkLog,
  canReadTeamWorkLog,
  canWriteWorkLog,
  deleteWorkLog,
  isEditable,
  loadWorkLogs,
  optimisticEntry,
  patchWorkLogCaches,
  updateWorkLog,
  workLogKey,
  type WorkLogEntry,
  type WorkLogInput,
  type WorkLogLoad,
  type WorkLogRange,
} from '../lib/workLog';
import { roleTitle } from '../lib/orgTermsStore';
import { WORKLOG_PEOPLE_KEY, loadWorkLogPeople, type WorkLogPeople } from '../lib/workLog';
import { breadcrumb, browseNodes, resolveBrowse, stepBack, type BrowsePath, type BrowsePerson } from '../lib/workLogBrowse';
import { format12, fromMinutes, minutesLabel, toMinutes, totalMinutes } from '../lib/workLogTime';
import { colors, font, radius, shadow } from '../theme/tokens';

type Props = {
  /** 'me' = write + my own entries. 'team' = read the people under me. */
  scope: 'me' | 'team';
  /** Role Home to return to when there is nothing to go back to, e.g. "/(hr)/home". */
  homeHref: string;
  /** Route of the other half of the feature (my log <-> team log). */
  otherHref?: string;
  /** The role's chats route, e.g. "/(ceo)/chats" (team log: "Message" opens a DM there). */
  chatsBase?: string;
};

/** The organisation's own word for a role ("Senior Pastor", "Teacher" ...). */
const roleName = (role: string | null | undefined) => roleTitle(role) ?? role ?? '';

const EMPTY: WorkLogLoad = { rows: [], error: null, truncated: false };

function groupByDay(rows: WorkLogEntry[]): { day: string; rows: WorkLogEntry[] }[] {
  const out: { day: string; rows: WorkLogEntry[] }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.day === r.workDate) last.rows.push(r);
    else out.push({ day: r.workDate, rows: [r] });
  }
  return out;
}

const dayTitle = (day: string, today: string) => {
  if (day === today) return `Today · ${formatDay(day)}`;
  if (day === addDays(today, -1)) return `Yesterday · ${formatDay(day)}`;
  return formatDay(day);
};

export function WorkLogScreen({ scope, homeHref, otherHref, chatsBase }: Props) {
  const router = useRouter();
  const tz = useOrgTimeZone();
  const today = orgToday(tz);
  const [role, setRole] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  // Always opens on "Today" (the 7 / 30 day views are one tap away).
  const [range, setRange] = useState<WorkLogRange>('today');
  const [data, setData] = useState<WorkLogLoad>(EMPTY);
  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState('');
  // composer sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<WorkLogEntry | null>(null);
  const [retryText, setRetryText] = useState<string | undefined>(undefined);
  // message sheet (team)
  const [messageFor, setMessageFor] = useState<WorkLogEntry | null>(null);

  useEffect(() => {
    let live = true;
    void getMyProfile().then((p) => {
      if (!live) return;
      setRole(p?.role ?? null);
      setUid(p?.id ?? null);
    });
    return () => {
      live = false;
    };
  }, []);

  const key = workLogKey(scope, range);
  const { loading } = useSwrFocus<WorkLogLoad>({
    key,
    load: () => loadWorkLogs({ range, scope }),
    staleMs: 15_000,
    tick,
    onData: (d) => setData(d),
    onSoftError: (d) => setData((cur) => ({ ...cur, error: d.error })),
  });
  const rows = data.rows;

  // ---- browse the team: branch -> department -> person -> entries (cached, so every step is instant)
  const [path, setPath] = useState<BrowsePath>({});
  const [peopleData, setPeopleData] = useState<WorkLogPeople>({ people: [], catalog: { branches: {}, depts: {} }, error: null });
  useSwrFocus<WorkLogPeople>({
    key: scope === 'team' ? WORKLOG_PEOPLE_KEY : `${WORKLOG_PEOPLE_KEY}.none`,
    load: scope === 'team' ? loadWorkLogPeople : async () => ({ people: [], catalog: { branches: {}, depts: {} }, error: null }),
    staleMs: 60_000,
    tick,
    onData: (d) => setPeopleData(d),
    onSoftError: () => undefined,
  });
  // A server without SQL 092 sends no list: use the people who wrote entries instead (one group).
  const browsePeople = useMemo<BrowsePerson[]>(() => {
    if (peopleData.people.length > 0) return peopleData.people;
    const seen = new Map<string, BrowsePerson>();
    for (const r of rows) {
      if (!seen.has(r.userId)) seen.set(r.userId, { id: r.userId, name: r.authorName ?? 'Team member', initials: r.authorInitials ?? '?', role: r.authorRole, branchId: null, deptId: null });
    }
    return [...seen.values()];
  }, [peopleData.people, rows]);
  const retry = useCallback(() => {
    markSwrDirty();
    setTick((t) => t + 1);
  }, []);

  const canWrite = scope === 'me' && canWriteWorkLog(role);
  const canSeeTeam = canReadTeamWorkLog(role);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(homeHref as never);
  }, [router, homeHref]);

  // ---------- composer defaults: continue from the last entry of today, finish "now" ----------
  const nowHm = orgTime(Date.now(), tz);
  const todays = useMemo(() => rows.filter((r) => r.workDate === today && !r.pending), [rows, today]);
  const defaults = useMemo(() => {
    const end = nowHm === '—' ? '12:00' : nowHm;
    const lastEnd = todays.reduce<string | null>((m, r) => (r.endTime && (!m || r.endTime > m) ? r.endTime : m), null);
    let start = lastEnd && lastEnd < end ? lastEnd : fromMinutes(toMinutes(end) - 60);
    if (toMinutes(start) >= toMinutes(end)) start = fromMinutes(Math.max(0, toMinutes(end) - 30));
    return { start, end };
  }, [todays, nowHm]);

  // ---------- optimistic writes: the screen changes first, the server confirms ----------
  const apply = (fn: (r: WorkLogEntry[]) => WorkLogEntry[]) => {
    setData((cur) => ({ ...cur, rows: fn(cur.rows) }));
    patchWorkLogCaches(fn);
  };

  const submit = (input: WorkLogInput) => {
    setSheetOpen(false);
    setRetryText(undefined);
    if (editing) {
      const before = editing;
      const patched: WorkLogEntry = {
        ...before,
        description: input.description.trim(),
        startTime: input.startTime,
        endTime: input.endTime,
        minutes: toMinutes(input.endTime) - toMinutes(input.startTime),
      };
      setEditing(null);
      apply((r) => r.map((e) => (e.id === before.id ? patched : e)));
      void updateWorkLog(before.id, input, nowHm).then((res) => {
        if (res.ok) {
          apply((r) =>
            r.map((e) =>
              e.id === before.id
                ? { ...res.value, authorName: e.authorName, authorRole: e.authorRole, authorInitials: e.authorInitials }
                : e,
            ),
          );
        } else {
          apply((r) => r.map((e) => (e.id === before.id ? before : e)));
          Alert.alert('Not saved', res.error);
        }
      });
      return;
    }
    const tmp = optimisticEntry(uid ?? '', input, tz);
    apply((r) => [tmp, ...r.filter((e) => e.id !== tmp.id)]);
    void addWorkLog(input, nowHm).then((res) => {
      if (res.ok) {
        apply((r) => r.map((e) => (e.id === tmp.id ? res.value : e)));
        markSwrDirty();
      } else {
        apply((r) => r.filter((e) => e.id !== tmp.id));
        setRetryText(input.description);
        setSheetOpen(true);
        Alert.alert('Not saved', res.error);
      }
    });
  };

  const remove = () => {
    const target = editing;
    if (!target) return;
    Alert.alert('Delete this entry?', 'It will be removed from your work log.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setSheetOpen(false);
          setEditing(null);
          apply((r) => r.filter((e) => e.id !== target.id));
          void deleteWorkLog(target.id).then((res) => {
            if (!res.ok) {
              apply((r) => [target, ...r]);
              Alert.alert('Not deleted', res.error);
            }
          });
        },
      },
    ]);
  };

  const openNew = () => {
    setEditing(null);
    setRetryText(undefined);
    setSheetOpen(true);
  };
  const openEdit = (e: WorkLogEntry) => {
    setEditing(e);
    setSheetOpen(true);
  };

  const searching = scope === 'team' && search.trim().length > 0;
  const browseView = useMemo(() => resolveBrowse(browsePeople, path), [browsePeople, path]);
  const browsing = scope === 'team' && !searching && browseView.level !== 'entries';
  const nodes = useMemo(() => (browsing ? browseNodes(browsePeople, rows, peopleData.catalog, path) : []), [browsing, browsePeople, rows, peopleData.catalog, path]);
  const crumbs = useMemo(() => (scope === 'team' ? breadcrumb(browsePeople, peopleData.catalog, path) : []), [scope, browsePeople, peopleData.catalog, path]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (scope !== 'team') return rows;
    if (q) return rows.filter((r) => (r.authorName ?? '').toLowerCase().includes(q) || r.description.toLowerCase().includes(q));
    if (path.userId) return rows.filter((r) => r.userId === path.userId);
    if (browseView.level === 'entries') return rows;
    return rows;
  }, [rows, search, scope, path.userId, browseView.level]);
  const pickNode = (key: string, personId?: string) => {
    if (browseView.level === 'branch') setPath({ branchKey: key });
    else if (browseView.level === 'dept') setPath({ ...path, branchKey: browseView.branchKey, deptKey: key });
    else setPath({ ...path, branchKey: browseView.branchKey, deptKey: browseView.deptKey, userId: personId ?? key });
  };
  const goUp = () => {
    if (scope === 'team' && !searching) {
      const back = stepBack(browsePeople, path);
      if (back) {
        setPath(back);
        return;
      }
    }
    goBack();
  };
  const groups = useMemo(() => groupByDay(shown), [shown]);
  const todayMinutes = totalMinutes(todays);

  const exportCsv = async () => {
    const csv = toCsv(
      [
        { header: 'Date', value: (r: WorkLogEntry) => r.workDate },
        { header: 'Name', value: (r) => r.authorName },
        { header: 'Role', value: (r) => roleName(r.authorRole) },
        { header: 'Started', value: (r) => format12(r.startTime) },
        { header: 'Finished', value: (r) => format12(r.endTime) },
        { header: 'Minutes', value: (r) => r.minutes },
        { header: 'Time spent', value: (r) => minutesLabel(r.minutes) },
        { header: 'Work done', value: (r) => r.description },
      ],
      shown,
    );
    await shareCsv(csvFileName(scope === 'me' ? 'my-work-log' : 'team-work-log', addDays(today, -RANGE_DAYS[range]), 'to', today), csv);
  };

  const title = scope === 'me' ? 'My work log' : 'Team work log';

  return (
    <Screen scroll>
      <ScreenHeader
        title={title}
        homeHref={homeHref}
        onBack={goUp}
        right={
          <View style={{ flexDirection: 'row', gap: 16 }}>
            {scope === 'team' && shown.length > 0 ? (
              <Pressable onPress={() => void exportCsv()} accessibilityRole="button" accessibilityLabel="Export the work log to a spreadsheet" hitSlop={8}>
                <Text style={styles.link}>Export</Text>
              </Pressable>
            ) : null}
            {otherHref && (scope === 'team' || canSeeTeam) ? (
              <Pressable
                onPress={() => router.push(otherHref as never)}
                accessibilityRole="button"
                accessibilityLabel={scope === 'me' ? 'Open team work log' : 'Open my work log'}
                hitSlop={8}
              >
                <Text style={styles.link}>{scope === 'me' ? 'Team' : 'My log'}</Text>
              </Pressable>
            ) : null}
          </View>
        }
      />

      {scope === 'me' && role != null && !canWrite ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>The CEO reads the team’s work log but does not write one.</Text>
        </View>
      ) : null}

      {canWrite ? (
        <>
          <View style={styles.summary}>
            <View style={styles.summaryIcon}>
              <Icon name="clock" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryBig}>{todayMinutes > 0 ? minutesLabel(todayMinutes) : 'Nothing logged yet'}</Text>
              <Text style={styles.summarySub}>
                {todays.length === 0 ? 'Today · tell your manager what you worked on' : `Today · ${todays.length} ${todays.length === 1 ? 'entry' : 'entries'}`}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={openNew}
            style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}
            accessibilityRole="button"
            accessibilityLabel="Log work"
          >
            <Icon name="plus" size={20} color="#fff" />
            <Text style={styles.ctaText}>Log work</Text>
          </Pressable>
        </>
      ) : null}

      <SegmentedControl
        options={[
          { value: 'today', label: 'Today' },
          { value: '7', label: '7 days' },
          { value: '30', label: '30 days' },
        ]}
        value={range}
        onChange={setRange}
        style={{ marginBottom: 12 }}
      />

      {scope === 'team' ? (
        <View style={styles.search}>
          <Icon name="search" size={16} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search a name or a word"
            placeholderTextColor={colors.muted}
            style={styles.searchInput}
            accessibilityLabel="Search the team work log"
            autoCorrect={false}
          />
        </View>
      ) : null}

      {scope === 'team' && !searching && crumbs.length > 0 ? (
        <View style={styles.crumbs}>
          <Ionicons name="git-network-outline" size={14} color={colors.teal} />
          <Text style={styles.crumbText} numberOfLines={1}>{crumbs.join('  ›  ')}</Text>
        </View>
      ) : null}

      <LoadErrorState error={data.error} onRetry={retry} hasData={rows.length > 0} />

      {browsing ? (
        nodes.length === 0 ? (
          loading ? (
            <ListSkeleton rows={3} />
          ) : (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Icon name="edit" size={26} color={colors.teal} />
              </View>
              <Text style={styles.emptyTitle}>No one to show yet</Text>
              <Text style={styles.emptyBody}>The people you manage appear here, grouped by branch and department.</Text>
            </View>
          )
        ) : (
          nodes.map((n) => (
            <Pressable
              key={n.key}
              onPress={() => pickNode(n.key, n.person?.id)}
              style={({ pressed }) => [styles.node, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
              accessibilityLabel={`${n.title}, ${n.subtitle}`}
            >
              {n.person ? (
                <Avatar initials={n.person.initials} userId={n.person.id} size={40} />
              ) : (
                <View style={styles.nodeIcon}>
                  <Ionicons name={browseView.level === 'branch' ? 'business-outline' : 'people-outline'} size={20} color={colors.teal} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.nodeTitle} numberOfLines={1}>{n.title}</Text>
                <Text style={styles.nodeSub} numberOfLines={1}>
                  {n.person ? `${roleName(n.person.role)}${roleName(n.person.role) ? ' · ' : ''}${n.subtitle}` : n.subtitle}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.muted} />
            </Pressable>
          ))
        )
      ) : loading && rows.length === 0 ? (
        <ListSkeleton rows={3} />
      ) : groups.length === 0 && !data.error ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Icon name="edit" size={26} color={colors.teal} />
          </View>
          <Text style={styles.emptyTitle}>
            {scope === 'me'
              ? range === 'today'
                ? 'Nothing logged today'
                : 'Nothing logged yet'
              : search.trim()
              ? 'No matches'
              : range === 'today'
              ? 'No entries today'
              : 'No entries in this period'}
          </Text>
          <Text style={styles.emptyBody}>
            {scope === 'me'
              ? 'Tap “Log work” to add what you worked on, with the time you started and finished.'
              : 'Entries written by the people you manage show up here.'}
          </Text>
        </View>
      ) : (
        groups.map((g) => (
          <View key={g.day} style={{ marginBottom: 6 }}>
            <Text style={styles.day}>{dayTitle(g.day, today)}</Text>
            {g.rows.map((e) => {
              const mine = scope === 'me';
              const editable = mine && isEditable(e);
              const body = (
                <>
                  {!mine ? (
                    <View style={styles.author}>
                      <Avatar initials={e.authorInitials ?? '?'} userId={e.userId} size={34} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.authorName} numberOfLines={1}>
                          {e.authorName ?? 'Team member'}
                        </Text>
                        <Text style={styles.authorRole}>{roleName(e.authorRole)}</Text>
                      </View>
                    </View>
                  ) : null}
                  <View style={styles.timeRow}>
                    {e.startTime && e.endTime ? (
                      <Text style={styles.range}>
                        {format12(e.startTime)} – {format12(e.endTime)}
                      </Text>
                    ) : (
                      <Text style={styles.rangeMuted}>Logged at {orgClock12(e.createdAt, tz)}</Text>
                    )}
                    {e.minutes ? (
                      <View style={styles.chip}>
                        <Text style={styles.chipText}>{minutesLabel(e.minutes)}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.body}>{e.description}</Text>
                  {e.pending ? <Text style={styles.saving}>Saving…</Text> : null}
                  {editable ? (
                    <View style={styles.editHint}>
                      <Icon name="edit" size={13} color={colors.teal} />
                      <Text style={styles.editHintText}>Tap to edit</Text>
                    </View>
                  ) : null}
                  {!mine && chatsBase ? (
                    <Pressable
                      onPress={() => setMessageFor(e)}
                      style={({ pressed }) => [styles.msgBtn, pressed && { opacity: 0.85 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Message ${e.authorName ?? 'this person'} about this entry`}
                    >
                      <Icon name="chat" size={15} color={colors.teal} />
                      <Text style={styles.msgBtnText}>Message about this</Text>
                    </Pressable>
                  ) : null}
                </>
              );
              return editable ? (
                <Pressable
                  key={e.id}
                  style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
                  onPress={() => openEdit(e)}
                  accessibilityRole="button"
                  accessibilityLabel="Edit this entry"
                >
                  {body}
                </Pressable>
              ) : (
                <View key={e.id} style={[styles.card, e.pending && { opacity: 0.7 }]}>
                  {body}
                </View>
              );
            })}
          </View>
        ))
      )}
      {data.truncated ? <Text style={styles.truncated}>Showing the newest 400 entries. Narrow the period to see older ones.</Text> : null}

      {canWrite ? (
        <WorkLogEntrySheet
          visible={sheetOpen}
          editing={editing}
          defaultStart={defaults.start}
          defaultEnd={defaults.end}
          nowHm={nowHm === '—' ? '23:59' : nowHm}
          todays={todays}
          retryText={retryText}
          onClose={() => {
            setSheetOpen(false);
            setEditing(null);
          }}
          onSubmit={submit}
          onDelete={editing ? remove : undefined}
        />
      ) : null}
      {scope === 'team' && chatsBase ? <WorkLogMessageSheet entry={messageFor} chatsBase={chatsBase} onClose={() => setMessageFor(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  crumbText: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  node: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, marginBottom: 10 },
  nodeIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  nodeTitle: { fontFamily: font.bold, fontSize: 16, color: colors.ink },
  nodeSub: { fontFamily: font.regular, fontSize: 12.5, color: colors.muted, marginTop: 2 },
  link: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  note: { backgroundColor: colors.soft, borderRadius: radius.md, padding: 12, marginBottom: 12 },
  noteText: { fontFamily: font.regular, fontSize: 13, color: colors.ink },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.teal,
    borderRadius: radius.xl,
    padding: 16,
    marginBottom: 12,
  },
  summaryIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  summaryBig: { fontFamily: font.bold, fontSize: 22, color: '#fff' },
  summarySub: { fontFamily: font.regular, fontSize: 13, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  cta: {
    flexDirection: 'row',
    gap: 8,
    height: 54,
    borderRadius: radius.lg,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  ctaText: { fontFamily: font.bold, fontSize: 16, color: '#fff' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: { flex: 1, paddingVertical: 10, fontFamily: font.regular, fontSize: 14, color: colors.ink },
  day: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, marginVertical: 8 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 10,
    gap: 8,
    ...shadow.card,
  },
  author: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorName: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  authorRole: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  range: { fontFamily: font.bold, fontSize: 16, color: colors.ink },
  rangeMuted: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  chip: { backgroundColor: colors.soft, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  body: { fontFamily: font.regular, fontSize: 15, color: colors.ink, lineHeight: 22 },
  saving: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  editHint: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  editHintText: { fontFamily: font.medium, fontSize: 12, color: colors.teal },
  msgBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.teal,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  msgBtnText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  empty: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyIcon: { width: 56, height: 56, borderRadius: 18, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', paddingHorizontal: 24 },
  truncated: { fontFamily: font.regular, fontSize: 12, color: colors.muted, textAlign: 'center', marginVertical: 12 },
});
