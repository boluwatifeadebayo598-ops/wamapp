import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Icon } from './Icon';
import { LoadErrorState } from './LoadErrorState';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { useLoadError } from '../hooks/useLoadError';
import { assignShift, type Shift } from '../lib/companyPolicy';
import { loadAssignShiftsBundle, type AssignShiftsBundle } from '../lib/assignShiftsData';
import { deptHeadText, deptFromDirectory, LEADERSHIP_DEPT_ID, loadTeamDirectory, type OrgPerson, type TeamDirectory, type TeamManagerRole } from '../lib/people';
import { getAuthUserId } from '../lib/session';
import { teamDirKey } from '../lib/tabKeys';
import { colors, font, radius } from '../theme/tokens';

export type AssignRole = 'ceo' | 'hr' | 'branch' | 'hod' | 'national' | 'state' | 'regional';
type Bundle = AssignShiftsBundle;

/** HR/Admin is scoped like a Branch Manager (their branch); everyone else maps to their own team scope. */
const dirRole = (r: AssignRole): TeamManagerRole => (r === 'hr' ? 'branch' : r);
const dirKey = (r: AssignRole, branch?: string | null) => teamDirKey(dirRole(r), branch ?? null);
const trimTime = (t: string) => t.slice(0, 5);
const times = (s: { start: string; end: string }) => `${trimTime(s.start)}–${trimTime(s.end)}`;


function useBundle() {
  const [b, setB] = useState<Bundle | null>(null);
  const { error, setError, tick, retry } = useLoadError();
  const { loading } = useSwrFocus({
    key: 'assign.shifts.bundle',
    load: loadAssignShiftsBundle,
    tick,
    onData: (r: Bundle) => setB(r),
    onSoftError: () => setError('Could not load shifts.'),
  });
  return { b, loading: loading && !b, error, retry };
}

function useDir(role: AssignRole, branchId?: string | null) {
  const [dir, setDir] = useState<TeamDirectory | null>(null);
  const { error, setError, tick, retry } = useLoadError();
  const filter = role === 'ceo' || role === 'national' ? branchId ?? null : null;
  const { loading } = useSwrFocus({
    key: dirKey(role, filter),
    load: () => loadTeamDirectory(dirRole(role), filter ? { branchFilter: filter } : undefined),
    tick,
    onData: (d: TeamDirectory) => {
      setDir(d);
      setError(d.error ?? null);
    },
    onSoftError: (d: TeamDirectory) => setError(d.error ?? null),
  });
  return { dir, loading: loading && !dir, error, retry };
}

/** Shown instead of the flow when the company runs fixed hours (or has no shifts yet). */
function NoShifts({ role, base, fixed }: { role: AssignRole; base: string; fixed: boolean }) {
  const router = useRouter();
  const canSetUp = role === 'ceo' || role === 'hr';
  return (
    <View style={st.empty}>
      <Text style={st.emptyTitle}>{fixed ? 'Your company uses fixed hours' : 'No shifts yet'}</Text>
      <Text style={st.emptyBody}>
        {fixed
          ? 'Everyone works the same hours. Turn on shifts to put people on Morning, Afternoon, Evening or your own shifts. You can switch back any time.'
          : 'Add at least one shift (name + start and end time) before you can assign people to it.'}
      </Text>
      {canSetUp ? (
        <Button label={fixed ? 'Set up shifts' : 'Add shifts'} onPress={() => router.push(`${base}/work-hours` as never)} />
      ) : (
        <Text style={st.emptyBody}>Ask the CEO or HR/Admin to set up shifts.</Text>
      )}
    </View>
  );
}

/** Step 1: branches (CEO, multi-branch) -> departments. A HOD skips straight to their own people. */
export function AssignShiftsIndex({ role, base }: { role: AssignRole; base: string }) {
  const router = useRouter();
  const { branchId, branchName } = useLocalSearchParams<{ branchId?: string; branchName?: string }>();
  const { b, loading: bl } = useBundle();
  const { dir, loading, error, retry } = useDir(role, branchId ? String(branchId) : null);

  if (role === 'hod') return <AssignShiftsWorkers role={role} base={base} deptId="" />;

  const branchesStep = (role === 'ceo' || role === 'national') && !branchId && (dir?.branchChips.length ?? 0) > 1;
  const noShifts = !!b && b.policy.scheduleType !== 'shifts';
  const noRows = !!b && b.policy.scheduleType === 'shifts' && b.shifts.length === 0;

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Assign shifts" href={(branchId ? `${base}/assign-shifts` : `${base}/home`) as never} homeHref={`${base}/home` as never} replace={!branchId} />
      <Text style={st.h}>{branchesStep ? 'Choose a branch' : branchName ? String(branchName) : 'Choose a department'}</Text>
      <Text style={st.p}>
        {branchesStep ? 'Then a department, then a person.' : 'Tap a department to see its people and their current shift.'}
      </Text>
      {noShifts || noRows ? <NoShifts role={role} base={base} fixed={noShifts} /> : null}
      {!noShifts && !noRows ? (
        <>
          <LoadErrorState error={error} onRetry={retry} title="Couldn’t load the team" />
          {loading || bl ? <ActivityIndicator color={colors.teal} style={{ marginTop: 20 }} /> : null}
          {branchesStep
            ? dir?.branchChips.map((c) => (
                <Pressable
                  key={c.id}
                  style={st.card}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: `${base}/assign-shifts` as never, params: { branchId: c.id, branchName: c.name } } as never)}
                >
                  <View style={st.icon}>
                    <Icon name="building" size={16} color={colors.teal} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.title}>{c.name}</Text>
                    <Text style={st.meta}>{dir.people.filter((p) => p.branchId === c.id).length} people</Text>
                  </View>
                  <Icon name="chevron" size={18} color={colors.muted} />
                </Pressable>
              ))
            : dir?.departments.map((d) => (
                <Pressable
                  key={d.id}
                  style={st.card}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({ pathname: `${base}/assign-shifts/dept` as never, params: { deptId: d.id, deptName: d.name, ...(branchId ? { branchId: String(branchId) } : {}) } } as never)
                  }
                >
                  <View style={[st.icon, d.id === LEADERSHIP_DEPT_ID ? { backgroundColor: colors.teal } : null]}>
                    <Icon name={d.id === LEADERSHIP_DEPT_ID ? 'shield' : 'users'} size={16} color={d.id === LEADERSHIP_DEPT_ID ? '#fff' : colors.teal} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={st.title}>{d.name}</Text>
                    <Text style={st.meta}>
                      {deptHeadText(d)} · {d.count} {d.count === 1 ? 'person' : 'people'}
                    </Text>
                  </View>
                  <Icon name="chevron" size={18} color={colors.muted} />
                </Pressable>
              ))}
          {!loading && !error && dir && !branchesStep && dir.departments.length === 0 ? <Text style={st.meta}>No departments with people yet.</Text> : null}
        </>
      ) : null}
    </Screen>
  );
}

/** Step 2: one department's people with their current shift; tap one to pick a shift (saved at once). */
export function AssignShiftsWorkers({ role, base, deptId: forced }: { role: AssignRole; base: string; deptId?: string }) {
  const params = useLocalSearchParams<{ deptId?: string; deptName?: string; branchId?: string }>();
  const deptId = forced !== undefined ? forced : String(params.deptId ?? '');
  const branchId = params.branchId ? String(params.branchId) : null;
  const { b, loading: bl, retry: retryB } = useBundle();
  const { dir, loading, error, retry } = useDir(role, branchId);
  const [picking, setPicking] = useState<OrgPerson | null>(null);
  const [override, setOverride] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<string | null>(null);
  React.useEffect(() => {
    void getAuthUserId().then(setMe);
  }, []);

  const people = useMemo(() => {
    if (!dir) return [];
    if (role === 'hod') return dir.people;
    return deptFromDirectory(dir, deptId).people;
  }, [dir, role, deptId]);
  const title = role === 'hod' ? dir?.deptName || 'Your department' : String(params.deptName || (dir && deptFromDirectory(dir, deptId).deptName) || 'Department');
  const shiftIdOf = (p: OrgPerson) => (p.id in override ? override[p.id] : b?.byPerson[p.id] ?? null);
  const shiftOf = (id: string | null) => (id ? b?.shifts.find((s) => s.id === id) ?? null : null);
  const noShifts = !!b && b.policy.scheduleType !== 'shifts';
  const noRows = !!b && b.policy.scheduleType === 'shifts' && b.shifts.length === 0;

  const choose = useCallback(
    async (shift: Shift | null) => {
      if (!picking || busy) return;
      const person = picking;
      setBusy(true);
      const before = person.id in override ? override[person.id] : b?.byPerson[person.id] ?? null;
      setOverride((o) => ({ ...o, [person.id]: shift?.id ?? null })); // instant
      setPicking(null);
      const r = await assignShift(person.id, shift?.id ?? null);
      setBusy(false);
      if (!r.ok) {
        setOverride((o) => ({ ...o, [person.id]: before }));
        Alert.alert('Could not change the shift', r.error ?? 'Try again.');
        return;
      }
      retryB();
    },
    [picking, busy, override, b, retryB],
  );

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={title} href={(role === 'hod' ? `${base}/home` : `${base}/assign-shifts`) as never} homeHref={`${base}/home` as never} replace={role === 'hod'} />
      <Text style={st.h}>{title}</Text>
      <Text style={st.p}>Tap a person to choose their shift. It saves at once and they are notified.</Text>
      {noShifts || noRows ? <NoShifts role={role} base={base} fixed={noShifts} /> : null}
      {!noShifts && !noRows ? (
        <>
          <LoadErrorState error={error} onRetry={retry} title="Couldn’t load the team" />
          {loading || bl ? <ActivityIndicator color={colors.teal} style={{ marginTop: 20 }} /> : null}
          {people.map((p) => {
            const sh = shiftOf(shiftIdOf(p));
            const self = me === p.id && role !== 'ceo';
            return (
              <Pressable
                key={p.id}
                style={st.card}
                disabled={self}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${sh ? sh.name : 'company hours'}`}
                onPress={() => setPicking(p)}
              >
                <Avatar initials={p.initials} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={st.title}>{p.name}{self ? ' (you)' : ''}</Text>
                  <Text style={st.meta}>{p.jobTitle || p.role}</Text>
                </View>
                <View style={[st.pill, sh ? st.pillOn : null]}>
                  <Text style={[st.pillText, sh ? { color: colors.teal } : null]}>
                    {sh ? `${sh.name} ${times(sh)}` : b ? `Company hours ${trimTime(b.policy.workStart)}–${trimTime(b.policy.workEnd)}` : '…'}
                  </Text>
                </View>
              </Pressable>
            );
          })}
          {!loading && !error && people.length === 0 ? <Text style={st.meta}>No one here yet.</Text> : null}
        </>
      ) : null}

      <Modal visible={!!picking} transparent animationType="slide" onRequestClose={() => setPicking(null)}>
        <Pressable style={st.backdrop} onPress={() => setPicking(null)} accessibilityLabel="Close" />
        <View style={st.sheet}>
          <Text style={st.sheetTitle}>{picking?.name}</Text>
          <Text style={st.sheetSub}>Choose a shift</Text>
          {(b?.shifts ?? []).map((s) => {
            const on = picking ? shiftIdOf(picking) === s.id : false;
            return (
              <Pressable key={s.id} style={[st.opt, on && st.optOn]} accessibilityRole="button" onPress={() => void choose(s)}>
                <Text style={[st.optName, on && { color: colors.teal }]}>{s.name}</Text>
                <Text style={st.optTime}>{times(s)}</Text>
                {on ? <Icon name="check" size={16} color={colors.teal} /> : null}
              </Pressable>
            );
          })}
          <Pressable style={st.opt} accessibilityRole="button" onPress={() => void choose(null)}>
            <Text style={st.optName}>Company hours</Text>
            <Text style={st.optTime}>{b ? `${trimTime(b.policy.workStart)}–${trimTime(b.policy.workEnd)}` : ''}</Text>
          </Pressable>
          <Button label="Cancel" variant="ghost" onPress={() => setPicking(null)} />
        </View>
      </Modal>
    </Screen>
  );
}

const st = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, marginTop: 4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19, marginTop: 4, marginBottom: 14 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 14, marginBottom: 10 },
  icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  pill: { backgroundColor: colors.soft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, maxWidth: 150 },
  pillOn: { backgroundColor: '#E6F6F3' },
  pillText: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  empty: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 16, gap: 10 },
  emptyTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  emptyBody: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 30, gap: 8 },
  sheetTitle: { fontFamily: font.bold, fontSize: 18, color: colors.ink },
  sheetSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginBottom: 4 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 13 },
  optOn: { borderColor: colors.teal, backgroundColor: '#F1FBF9' },
  optName: { flex: 1, fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  optTime: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
});
