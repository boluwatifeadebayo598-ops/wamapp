import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Chip, Icon, Screen } from '../../../src/components';
import { BranchComparisonCard } from '../../../src/components/BranchComparisonCard';

import { useOrg } from '../../../src/context/OrgContext';
import { branches, ceo, departments, workers } from '../../../src/data/mock';
import {
  loadTeamDirectory,
  type OrgBranch,
  type OrgPerson,
  type TeamDeptRow,
} from '../../../src/lib/people';
import { deptHeadText, LEADERSHIP_DEPT_ID } from '../../../src/lib/people';
import { loadDisplayMe } from '../../../src/lib/me';
import { colors, font, radius, shadow, layout } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

type LiveBranchCard = {
  id: string;
  name: string;
  headcount: number;
  depts: number;
};

export default function TeamIndex() {
  useSeenOnFocus(['invite']);
  const router = useRouter();
  const { orgMode, hasRemotes } = useOrg();
  const [q, setQ] = useState('');
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [liveDepts, setLiveDepts] = useState<TeamDeptRow[] | null>(null);
  const [livePeople, setLivePeople] = useState<OrgPerson[] | null>(null);
  const [liveBranches, setLiveBranches] = useState<OrgBranch[] | null>(null);
  const [orgLabel, setOrgLabel] = useState('');

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  useSwrFocus({
    key: TAB_KEYS.team('ceo'),
    load: () => loadTeamDirectory('ceo'),
    tick,
    onData: (dir) => {
      setLoadError(dir.error ?? null);
      setLive(dir.live);
      setReady(true);
      if (!dir.live) return;
      setLiveDepts(dir.departments);
      setLivePeople(dir.people);
      setLiveBranches(dir.branchChips);
    },
    onSoftError: (dir) => setLoadError(dir.error ?? null),
  });
  useEffect(() => {
    let cancelled = false;
    void loadDisplayMe({
      name: ceo.name,
      initials: ceo.initials,
      title: ceo.title,
      org: ceo.org,
      email: ceo.email,
      phone: ceo.phone,
    }).then((me) => {
      if (cancelled) return;
      if (me.live && me.org) setOrgLabel(me.org);
      else if (!me.live) setOrgLabel(ceo.org);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const countries = useMemo(
    () => (live || !ready ? 0 : new Set(branches.map((b) => b.countryCode)).size),
    [live, ready],
  );

  const peopleCount = live
    ? (livePeople?.length ?? 0)
    : ready
      ? workers.length
      : 0;
  const deptRows = live
    ? (liveDepts ?? [])
    : ready
      ? departments.map((d) => ({
          id: d.id,
          name: d.name,
          hodName: d.hodName,
          count: d.headcount,
          headcount: d.headcount,
        }))
      : [];

  const branchCards: LiveBranchCard[] = useMemo(() => {
    if (live && liveBranches) {
      const people = livePeople ?? [];
      return liveBranches.map((b) => {
        const members = people.filter((p) => p.branchId === b.id);
        const deptSet = new Set(members.map((p) => p.deptId).filter(Boolean));
        return {
          id: b.id,
          name: b.name,
          headcount: members.length,
          depts: deptSet.size,
        };
      });
    }
    if (!ready) return [];
    return branches.map((b) => ({
      id: b.id,
      name: b.name,
      headcount: b.headcount,
      depts: b.depts,
    }));
  }, [live, liveBranches, livePeople, ready]);

  const filteredDepts = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return deptRows.filter(
      (d) =>
        !qq ||
        d.name.toLowerCase().includes(qq) ||
        d.hodName.toLowerCase().includes(qq),
    );
  }, [deptRows, q]);

  const filteredBranches = useMemo(() => {
    const qq = q.trim().toLowerCase();
    if (!qq) return branchCards;
    if (live) {
      return branchCards.filter((b) => b.name.toLowerCase().includes(qq));
    }
    return branches
      .filter(
        (b) =>
          b.name.toLowerCase().includes(qq) ||
          b.city.toLowerCase().includes(qq),
      )
      .map((b) => ({
        id: b.id,
        name: b.name,
        headcount: b.headcount,
        depts: b.depts,
      }));
  }, [branchCards, q, live]);

  if (orgMode === 'single') {
    return (
      <Screen scroll tabFriendly>
        <View style={styles.titleRow}>
          <Text style={styles.h}>Team</Text>
          <View style={styles.pillTeal}>
            <Text style={styles.pillTealText}>1 location</Text>
          </View>
        </View>
        <View style={styles.pillPurple}>
          <Text style={styles.pillPurpleText}>SINGLE-LOCATION ORG</Text>
        </View>
        <Text style={styles.crumb}>
          {orgLabel}
          {live ? ' · All departments' : ready ? ' · Demo org' : ''}
        </Text>

        <View style={styles.searchWrap}>
          <Icon name="search" size={16} color={colors.muted} />
          <TextInput
            style={styles.search}
            placeholder="Search people or departments"
            placeholderTextColor={colors.muted}
            value={q}
            onChangeText={setQ}
          />
        </View>

        <View style={styles.statRow}>
          <View style={styles.statCard}>
            <Text style={styles.statVal}>{peopleCount}</Text>
            <Text style={styles.statLbl}>People</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statVal}>{filteredDepts.length}</Text>
            <Text style={styles.statLbl}>Departments</Text>
          </View>
        </View>

        <View style={styles.infoGold}>
          <Icon name="info" size={16} color={colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoGoldTitle}>Single-location org</Text>
            <Text style={styles.infoGoldBody}>
              Departments first — no branch list, country chips, or branch names beside workers.
              Add a branch later in Structure if you grow.
            </Text>
          </View>
        </View>

        <Text style={styles.section}>Departments</Text>
        <View style={styles.groupCard}>
          <LoadErrorState error={loadError} onRetry={retry} title="Couldn’t load the team" />
          {!loadError && filteredDepts.length === 0 ? (
            <Text style={styles.empty}>
              {live ? 'No departments with people yet.' : ready ? 'No matches.' : 'Loading…'}
            </Text>
          ) : null}
          {filteredDepts.map((d, i, arr) => (
            <Pressable
              key={d.id}
              style={[styles.deptRow, i < arr.length - 1 && styles.border]}
              onPress={() => router.push(`/(ceo)/team/${d.id}`)}
            >
              <View
                style={[
                  styles.deptIcon,
                  d.id === 'hr' || d.id === LEADERSHIP_DEPT_ID
                    ? { backgroundColor: colors.teal }
                    : null,
                ]}
              >
                <Icon
                  name={d.id === 'hr' || d.id === LEADERSHIP_DEPT_ID ? 'shield' : 'users'}
                  size={16}
                  color={d.id === 'hr' || d.id === LEADERSHIP_DEPT_ID ? '#fff' : colors.teal}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deptTitle}>{d.name}</Text>
                <Text style={styles.deptMeta}>
                  {deptHeadText(d)} · {d.count || d.headcount} people
                </Text>
              </View>
              {live ? (
                <Chip label={`${d.count}`} tone="teal" />
              ) : ready ? (
                <Chip
                  label={`${Math.min(100, 90 + (d.headcount % 10))}%`}
                  tone={d.headcount > 20 ? 'teal' : 'success'}
                />
              ) : null}
            </Pressable>
          ))}
        </View>

        <View style={styles.sectionRow}>
          <Text style={styles.section}>People · recent</Text>
          <Pressable onPress={() => router.push('/(ceo)/team/directory')}>
            <Text style={styles.seeAll}>Directory →</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  // Multi-branch
  return (
    <Screen scroll tabFriendly>
      <View style={styles.titleRow}>
        <Text style={styles.h}>Team</Text>
        <View style={styles.pillTeal}>
          <Text style={styles.pillTealText}>
            {live ? `${branchCards.length} locations` : `${countries} countries`}
          </Text>
        </View>
      </View>
      <View style={styles.pillPurple}>
        <Text style={styles.pillPurpleText}>MULTI-BRANCH ORG</Text>
      </View>
      <Text style={styles.crumb}>Organisation · {orgLabel}</Text>

      <View style={styles.searchWrap}>
        <Icon name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.search}
          placeholder="Search people or departments"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
        />
      </View>

      <View style={styles.statRow}>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>{peopleCount}</Text>
          <Text style={styles.statLbl}>People</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statVal}>
            {live ? branchCards.length : countries}
          </Text>
          <Text style={styles.statLbl}>{live ? 'Locations' : 'Countries'}</Text>
        </View>
      </View>

      {hasRemotes && !live ? (
        <View style={styles.infoTeal}>
          <Icon name="globe" size={16} color={colors.teal} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTealTitle}>Multi-branch · international</Text>
            <Text style={styles.infoTealBody}>
              Branches span countries. Team, Requests, and Tickets stay branch-scoped. Has remotes —
              On-site / Remote chips appear on people.
            </Text>
          </View>
        </View>
      ) : null}

      {live ? (
        <View style={styles.infoTeal}>
          <Icon name="globe" size={16} color={colors.teal} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTealTitle}>Organisation directory</Text>
            <Text style={styles.infoTealBody}>
              All locations in your org. People counts come from live profiles — no invented geography.
            </Text>
          </View>
        </View>
      ) : null}

      <BranchComparisonCard onOpenBranch={(id) => router.push(`/(ceo)/team/branch/${id}` as never)} />

      <View style={styles.sectionRow}>
        <Text style={styles.section}>Branches</Text>
        <Pressable onPress={() => router.push('/(ceo)/team/directory')}>
          <Text style={styles.seeAll}>Directory →</Text>
        </Pressable>
      </View>

      <View style={{ gap: 10 }}>
        {filteredBranches.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No branches in this organisation yet.' : ready ? 'No matches.' : 'Loading…'}
          </Text>
        ) : null}
        {filteredBranches.map((b) => {
          const demo = !live ? branches.find((x) => x.id === b.id) : undefined;
          return (
            <Pressable
              key={b.id}
              style={[styles.branchCard, !live && b.id === 'ikeja' && styles.branchActive]}
              onPress={() => router.push(`/(ceo)/team/branch/${b.id}`)}
            >
              <View style={styles.branchTop}>
                <View style={styles.branchIcon}>
                  <Text style={styles.branchIconText}>{b.name[0]}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.branchName}>{b.name}</Text>
                    {demo?.countryCode ? (
                      <View style={styles.cc}>
                        <Text style={styles.ccText}>{demo.countryCode}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.branchSub}>
                    {demo
                      ? `${demo.city}, ${demo.country} · ${demo.role}`
                      : `${b.headcount} people in scope`}
                  </Text>
                </View>
                <Icon name="chevron" size={18} color={colors.muted} />
              </View>
              <View style={styles.branchFoot}>
                <Text style={styles.branchMeta}>
                  {b.headcount} people · {b.depts} depts
                  {demo ? ` · ${demo.remotes} remote` : ''}
                </Text>
                {demo ? (
                  <Text
                    style={[
                      styles.pctIn,
                      demo.pctIn < 90 ? { color: colors.warning } : { color: colors.teal },
                    ]}
                  >
                    {demo.pctIn}% in
                  </Text>
                ) : (
                  <Text style={[styles.pctIn, { color: colors.teal }]}>{b.headcount}</Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  pillTeal: {
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  pillTealText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  pillPurple: {
    alignSelf: 'flex-start',
    backgroundColor: colors.softPurple,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginTop: 8,
  },
  pillPurpleText: {
    fontFamily: font.semibold,
    fontSize: 10,
    color: colors.purple,
    letterSpacing: 0.6,
  },
  crumb: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 8, marginBottom: 14 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  search: {
    flex: 1,
    paddingVertical: 12,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.ink,
  },
  statRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  statVal: { fontFamily: font.bold, fontSize: 24, color: colors.ink },
  statLbl: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  infoTeal: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.teal,
    padding: 12,
    marginBottom: 16,
  },
  infoTealTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  infoTealBody: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
    lineHeight: 17,
  },
  infoGold: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.softGold,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#E8D9A8',
    padding: 12,
    marginBottom: 16,
  },
  infoGoldTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.warning },
  infoGoldBody: {
    fontFamily: font.regular,
    fontSize: 12,
    color: '#92400E',
    marginTop: 2,
    lineHeight: 17,
  },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 15, color: colors.ink, marginBottom: 10 },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: layout.sectionGap - layout.cardGap,
    marginBottom: 4,
  },
  seeAll: { fontFamily: font.semibold, fontSize: 13, color: colors.teal, marginBottom: 10 },
  branchCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  branchActive: { borderColor: colors.teal, borderWidth: 1.5 },
  branchTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  branchIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  branchIconText: { fontFamily: font.bold, fontSize: 16, color: colors.teal },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  branchName: { fontFamily: font.semibold, fontSize: 16, color: colors.ink },
  cc: {
    backgroundColor: colors.softPurple,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  ccText: { fontFamily: font.bold, fontSize: 10, color: colors.purple },
  branchSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  branchFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  branchMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  pctIn: { fontFamily: font.bold, fontSize: 14 },
  groupCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 16,
  },
  deptRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  deptIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  deptMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: {
    padding: 16,
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
});
