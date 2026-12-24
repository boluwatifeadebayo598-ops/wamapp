import React, { useMemo, useState, useCallback } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Icon, Screen, ScreenHeader } from '../../../../src/components';
import { departments, getBranch, workersByBranch } from '../../../../src/data/mock';
import {
  loadTeamDirectory,
  reassignBranchManager,
  type OrgPerson,
  type TeamDeptRow,
} from '../../../../src/lib/people';
import { deptHeadText, LEADERSHIP_DEPT_ID, deptRowsFromPeople } from '../../../../src/lib/people';
import { getBranchManagerCard, cancelInvite, resendInvite, type BranchManagerCard } from '../../../../src/lib/invites';
import { teamDirKey } from '../../../../src/lib/tabKeys';
import { useSwrFocus } from '../../../../src/hooks/useSwrFocus';
import { colors, font, radius, shadow } from '../../../../src/theme/tokens';
import { LoadErrorState } from '../../../../src/components/LoadErrorState';
import { useLoadError } from '../../../../src/hooks/useLoadError';

function buildDeptRows(people: OrgPerson[], catalog: { id: string; name: string }[]): TeamDeptRow[] {
  return deptRowsFromPeople(people, catalog);
}

export default function BranchDepts() {
  const { branchId } = useLocalSearchParams<{ branchId: string }>();
  const router = useRouter();
  const demoBranch = getBranch(String(branchId));
  const demoPeople = workersByBranch(String(branchId));
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [branchName, setBranchName] = useState('Branch');
  const [liveDepts, setLiveDepts] = useState<TeamDeptRow[] | null>(null);
  const [peopleCount, setPeopleCount] = useState<number | null>(null);
  const [mgr, setMgr] = useState<BranchManagerCard>({ manager: null, pending: null });
  const [mgrBusy, setMgrBusy] = useState(false);
  const managerName = mgr.manager?.name ?? null;
  const [branchPeople, setBranchPeople] = useState<OrgPerson[]>([]);
  const [picking, setPicking] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  // One cached directory per branch (paints at once on a repeat visit, refreshes on focus); the dept rows come with it.
  useSwrFocus({
    key: teamDirKey('ceo', String(branchId)),
    load: () => loadTeamDirectory('ceo', { branchFilter: String(branchId) }),
    tick,
    onData: (dir) => {
      setLoadError(dir.error ?? null);
      setLive(dir.live);
      setReady(true);
      if (!dir.live) {
        setBranchName(demoBranch?.name ?? 'Branch');
        return;
      }
      setPeopleCount(dir.people.length);
      setBranchPeople(dir.people);
      setLiveDepts(dir.departments);
      const nameHit =
        dir.branchChips.find((b) => b.id === String(branchId))?.name ||
        dir.branchName ||
        dir.people.find((p) => p.branchId === String(branchId))?.branchName;
      if (nameHit) setBranchName(nameHit);
    },
    onSoftError: (dir) => setLoadError(dir.error ?? null),
  });

  // The branch manager's name is a separate, small lookup: it must not hold the department list back.
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void getBranchManagerCard(String(branchId)).then((card) => {
      if (!cancelled) setMgr(card);
    });
    return () => {
      cancelled = true;
    };
  }, [branchId, tick]));

  const deptsHere = useMemo(() => {
    if (live) return liveDepts ?? [];
    if (!ready) return [];
    return departments.map((d) => ({
      id: d.id,
      name: d.name,
      hodName: d.hodName,
      count: demoPeople.filter((w) => w.deptId === d.id).length,
      headcount: d.headcount,
    }));
  }, [live, liveDepts, ready, demoPeople]);

  const totalPeople = live
    ? (peopleCount ?? 0)
    : ready
      ? (demoBranch?.headcount ?? demoPeople.length)
      : 0;

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={branchName} href="/(ceo)/team" />
      <View style={styles.ccRow}>
        {!live && ready && demoBranch?.countryCode ? (
          <View style={styles.cc}>
            <Text style={styles.ccText}>{demoBranch.countryCode}</Text>
          </View>
        ) : null}
        <Text style={styles.p}>
          {live
            ? `${totalPeople} people · ${managerName ? `Manager: ${managerName}` : mgr.pending ? 'Branch Manager invited' : 'No branch manager yet'}`
            : ready
              ? `${demoBranch?.city}, ${demoBranch?.country} · ${demoBranch?.role}`
              : 'Loading…'}
        </Text>
      </View>

      {live ? (
        <View style={styles.mgrCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.mgrTitle}>Branch Manager</Text>
            {managerName ? (
              <>
                <Text style={styles.mgrName}>{managerName}</Text>
                {mgr.manager?.email ? <Text style={styles.mgrMail}>{mgr.manager.email}</Text> : null}
              </>
            ) : mgr.pending ? (
              <>
                <Text style={styles.mgrName}>{mgr.pending.name}</Text>
                <Text style={styles.mgrMail}>{mgr.pending.email} · invite pending — not accepted yet</Text>
              </>
            ) : (
              <Text style={styles.mgrNone}>No Branch Manager — invite or choose one so this branch rolls up properly.</Text>
            )}
            {mgr.pending && !managerName ? (
              <View style={styles.mgrActions}>
                <Pressable
                  disabled={mgrBusy}
                  accessibilityRole="button"
                  onPress={() => {
                    setMgrBusy(true);
                    void resendInvite(mgr.pending!.id).then((r) => {
                      setMgrBusy(false);
                      Alert.alert(r.ok ? 'Invite re-sent' : 'Could not send', r.ok ? `Emailed ${mgr.pending!.email} again.` : r.error ?? 'Try again.');
                    });
                  }}
                >
                  <Text style={styles.mgrBtn}>Resend</Text>
                </Pressable>
                <Pressable
                  disabled={mgrBusy}
                  accessibilityRole="button"
                  onPress={() =>
                    Alert.alert('Cancel this invite?', `${mgr.pending!.email} will no longer be able to join with it.`, [
                      { text: 'Keep', style: 'cancel' },
                      {
                        text: 'Cancel invite',
                        style: 'destructive',
                        onPress: () => {
                          void cancelInvite(mgr.pending!.id).then((r) => {
                            if (!r.ok) return Alert.alert('Could not cancel', r.error ?? 'Try again.');
                            retry();
                          });
                        },
                      },
                    ])
                  }
                >
                  <Text style={[styles.mgrBtn, { color: colors.warning }]}>Cancel invite</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
          <Pressable onPress={() => setPicking((v) => !v)} accessibilityRole="button">
            <Text style={styles.mgrBtn}>{picking ? 'Close' : managerName || mgr.pending ? 'Change' : 'Assign'}</Text>
          </Pressable>
        </View>
      ) : null}
      {live && picking ? (
        <View style={styles.pickList}>
          <Pressable
            style={styles.pickRow}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: '/(ceo)/team/branch/invite-manager',
                params: { branchId: String(branchId), branchName },
              } as never)
            }
          >
            <Text style={[styles.pickName, { color: colors.teal }]}>+ Invite a new Branch Manager</Text>
            <Text style={styles.pickMeta}>Name + email · {branchName} is pre-filled</Text>
          </Pressable>
          <Text style={styles.pickHint}>
            Or pick someone already at this branch. The previous Branch Manager becomes a Worker; their history stays.
          </Text>
          {branchPeople.filter((p) => p.active && p.role !== 'ceo' && p.name !== managerName).length === 0 ? (
            <Text style={styles.empty}>No one else at this branch yet.</Text>
          ) : null}
          {branchPeople
            .filter((p) => p.active && p.role !== 'ceo' && p.name !== managerName)
            .map((p) => (
              <Pressable
                key={p.id}
                style={styles.pickRow}
                onPress={() =>
                  Alert.alert('Change Branch Manager?', `${p.name} becomes the Branch Manager of ${branchName}.`, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Confirm',
                      onPress: () => {
                        void (async () => {
                          const r = await reassignBranchManager(String(branchId), p.id);
                          if (!r.ok) return Alert.alert('Could not change manager', r.error ?? 'Try again.');
                          setPicking(false);
                          retry();
                        })();
                      },
                    },
                  ])
                }
              >
                <Text style={styles.pickName}>{p.name}</Text>
                <Text style={styles.pickMeta}>{p.jobTitle || p.role}</Text>
              </Pressable>
            ))}
        </View>
      ) : null}

      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statVal}>{totalPeople}</Text>
          <Text style={styles.statLbl}>People</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statVal}>{deptsHere.length}</Text>
          <Text style={styles.statLbl}>Departments</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statVal, { color: colors.teal }]}>
            {live || !ready ? '—' : `${demoBranch?.pctIn ?? 90}%`}
          </Text>
          <Text style={styles.statLbl}>In today</Text>
        </View>
      </View>

      <Text style={styles.section}>Departments</Text>
      <View style={{ gap: 10 }}>
        <LoadErrorState error={loadError} onRetry={retry} title="Couldn’t load the team" />
        {!loadError && deptsHere.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No departments with people at this branch yet.' : ready ? 'No departments.' : 'Loading…'}
          </Text>
        ) : null}
        {deptsHere.map((d) => (
          <Pressable
            key={d.id}
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: '/(ceo)/team/[deptId]',
                params: { deptId: d.id, branchId: String(branchId) },
              })
            }
          >
            <View style={[styles.icon, d.id === LEADERSHIP_DEPT_ID ? { backgroundColor: colors.teal } : null]}>
              <Icon name={d.id === LEADERSHIP_DEPT_ID ? 'shield' : 'users'} size={16} color={d.id === LEADERSHIP_DEPT_ID ? '#fff' : colors.teal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{d.name}</Text>
              <Text style={styles.meta}>
                {deptHeadText(d)} · {d.count || d.headcount} people
              </Text>
            </View>
            <Icon name="chevron" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mgrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    marginBottom: 12,
  },
  mgrTitle: { fontFamily: font.regular, fontSize: 11, color: colors.muted },
  mgrName: { fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginTop: 2 },
  mgrNone: { fontFamily: font.regular, fontSize: 13, color: colors.warning, marginTop: 2, lineHeight: 18 },
  mgrMail: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  mgrActions: { flexDirection: 'row', gap: 16, marginTop: 8 },
  mgrBtn: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  pickList: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 12,
    overflow: 'hidden',
  },
  pickHint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, padding: 12, lineHeight: 18 },
  pickRow: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  pickName: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  pickMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 1 },
  ccRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  cc: {
    backgroundColor: colors.softPurple,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  ccText: { fontFamily: font.bold, fontSize: 11, color: colors.purple },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, flex: 1 },
  statRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    ...shadow.card,
  },
  statVal: { fontFamily: font.bold, fontSize: 20, color: colors.ink },
  statLbl: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 2 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginBottom: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
});
