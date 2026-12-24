import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useOrg } from '../../../src/context/OrgContext';
import { Button, Screen, ScreenHeader, WorkModePicker } from '../../../src/components';
import { workModeLabel, type WorkMode } from '../../../src/lib/workMode';
import { getOrgPerson, transferPerson, type OrgPerson } from '../../../src/lib/people';
import { deptsForBranch } from '../../../src/lib/orgCatalogStore';
import { useOrgCatalog } from '../../../src/hooks/useOrgCatalog';
import { assignShift, getPersonShiftId, listShifts, type Shift } from '../../../src/lib/companyPolicy';
import { colors, font, radius } from '../../../src/theme/tokens';

export default function Transfer() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();
  const { orgMode } = useOrg();
  const id = String(workerId ?? '');
  const [name, setName] = useState('…');
  const [meta, setMeta] = useState('');
  // shared, always-fresh org lists (cached, refetched on focus / after every create / realtime)
  const catalog = useOrgCatalog(['branches', 'depts']);
  const branches = catalog.branches;
  const [person, setPerson] = useState<OrgPerson | null | undefined>(undefined);
  const [personLive, setPersonLive] = useState(false);
  const [branchId, setBranchId] = useState('');
  // departments belong to one branch (SQL 067): only the target branch's own (and shared) ones
  const departments = useMemo(() => deptsForBranch(catalog.depts, branchId || null), [catalog.depts, branchId]);
  const [deptId, setDeptId] = useState('');
  const [workMode, setWorkMode] = useState<WorkMode>('onsite');
  const [busy, setBusy] = useState(false);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftId, setShiftId] = useState<string | null>(null);
  const [origShiftId, setOrigShiftId] = useState<string | null>(null);
  const structureReady = catalog.ready && person !== undefined;
  const isLive = catalog.live || personLive;

  useEffect(() => {
    let cancelled = false;
    void listShifts().then((r) => !cancelled && setShifts(r.rows));
    void getPersonShiftId(id).then((sid) => {
      if (cancelled) return;
      setShiftId(sid);
      setOrigShiftId(sid);
    });
    void getOrgPerson(id).then((personRes) => {
      if (cancelled) return;
      setPersonLive(personRes.live);
      setPerson(personRes.person ?? null);
      if (personRes.person) {
        setName(personRes.person.name);
        setWorkMode(personRes.person.workMode);
        setMeta(`${personRes.person.branchName} · ${personRes.person.deptName}`);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Pick the person's own branch / department by default, and re-validate the choice whenever the lists change
  // (a department created while this screen was open shows up here at once).
  useEffect(() => {
    if (!structureReady) return;
    setBranchId((cur) =>
      cur && branches.some((b) => b.id === cur)
        ? cur
        : person?.branchId && branches.some((b) => b.id === person.branchId)
          ? person.branchId
          : branches[0]?.id ?? '',
    );
    setDeptId((cur) =>
      cur && departments.some((d) => d.id === cur)
        ? cur
        : person?.deptId && departments.some((d) => d.id === person.deptId)
          ? person.deptId
          : departments[0]?.id ?? '',
    );
  }, [structureReady, branches, departments, person]);

  const confirm = async () => {
    if (!branchId || !deptId || busy) return;
    setBusy(true);
    const res = await transferPerson({ personId: id, branchId, deptId, workMode });
    if (res.ok && res.usedLive && shiftId !== origShiftId) {
      const sres = await assignShift(id, shiftId);
      if (!sres.ok) {
        setBusy(false);
        Alert.alert('Moved, but the shift was not changed', sres.error ?? 'Try again.');
        return;
      }
    }
    setBusy(false);
    if (!res.ok) {
      Alert.alert('Could not transfer', res.error ?? 'Try again.');
      return;
    }
    const bName = branches.find((b) => b.id === branchId)?.name ?? branchId;
    const dName = departments.find((d) => d.id === deptId)?.name ?? deptId;
    if (res.usedLive) {
      Alert.alert('Transferred', `${name} → ${bName} · ${dName} · ${workModeLabel(workMode)}`);
    } else {
      Alert.alert('Demo only', 'Sign in to apply this change in your organisation.');
    }
    router.dismissTo('/(hr)/people');
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Transfer" />
      <Text style={styles.h}>Transfer</Text>
      <Text style={styles.p}>
        {name} · {meta || '—'}
      </Text>
      {orgMode === 'multi' || branches.length > 1 ? (
        <>
          <Text style={styles.section}>Destination branch</Text>
          <Text style={styles.hint}>Transfer may move them out of your branch directory.</Text>
          <View style={styles.chips}>
            {branches.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => setBranchId(b.id)}
                style={[styles.chip, branchId === b.id && styles.chipOn]}
              >
                <Text style={[styles.chipText, branchId === b.id && styles.chipTextOn]}>
                  {b.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <Text style={styles.section}>Department</Text>
      {!structureReady ? (
        <Text style={styles.hint}>Loading departments…</Text>
      ) : isLive && departments.length === 0 ? (
        <Text style={styles.hint}>No departments yet — create one first (Create department).</Text>
      ) : null}
      <View style={styles.chips}>
        {departments.map((d) => (
          <Pressable
            key={d.id}
            onPress={() => setDeptId(d.id)}
            style={[styles.chip, deptId === d.id && styles.chipOn]}
          >
            <Text style={[styles.chipText, deptId === d.id && styles.chipTextOn]}>
              {d.name}
            </Text>
          </Pressable>
        ))}
      </View>
      {shifts.length > 0 ? (
        <>
          <Text style={styles.section}>Shift pattern</Text>
          <Text style={styles.hint}>Their history stays as it was recorded; the new shift applies from now on.</Text>
          <View style={styles.chips}>
            {[{ id: null as string | null, name: 'Company hours' }, ...shifts].map((s) => (
              <Pressable
                key={s.id ?? 'none'}
                onPress={() => setShiftId(s.id)}
                style={[styles.chip, shiftId === s.id && styles.chipOn]}
              >
                <Text style={[styles.chipText, shiftId === s.id && styles.chipTextOn]}>{s.name}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <Text style={styles.section}>Work mode</Text>
      <WorkModePicker value={workMode} onChange={setWorkMode} />
      <Button
        label={busy ? 'Saving…' : 'Confirm transfer'}
        disabled={!structureReady || !branchId || !deptId || busy}
        onPress={confirm}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 16,
  },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginBottom: 8 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 12, color: colors.ink },
  chipTextOn: { color: '#fff' },
});
