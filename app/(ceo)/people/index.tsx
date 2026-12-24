import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, Icon, IconName, ListCard, ListRow, Screen, ScreenHeader } from '../../../src/components';
import { workers } from '../../../src/data/mock';
import { loadTeamDirectory, type OrgPerson } from '../../../src/lib/people';
import { teamDirKey } from '../../../src/lib/tabKeys';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { colors, font, radius } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useLoadError } from '../../../src/hooks/useLoadError';

const ACTIONS: {
  id: string;
  title: string;
  subtitle: string;
  route: string;
  icon: IconName;
  danger?: boolean;
}[] = [
  {
    id: 'activation',
    title: 'Invite teammate',
    subtitle: 'Invite Admin · HR · HOD · Worker',
    route: '/(ceo)/people/activation',
    icon: 'user',
  },
  {
    id: 'bulk',
    title: 'Bulk invite upload',
    subtitle: 'CSV spreadsheet · many workers at once',
    route: '/(ceo)/people/bulk-upload',
    icon: 'file',
  },
  {
    id: 'promote',
    title: 'Promote',
    subtitle: 'Change role title · notify HOD',
    route: '/(ceo)/people/select?action=promote',
    icon: 'star',
  },
  {
    id: 'transfer',
    title: 'Transfer',
    subtitle: 'Move branch or department · intl',
    route: '/(ceo)/people/select?action=transfer',
    icon: 'users',
  },
  {
    id: 'remove',
    title: 'Remove from organisation',
    subtitle: 'Ends access · keeps history',
    route: '/(ceo)/people/select?action=remove',
    icon: 'trash',
    danger: true,
  },
];

export default function PeopleMgmt() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [live, setLive] = useState(false);
  const [recent, setRecent] = useState<OrgPerson[]>([]);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  // The CEO's cached team directory (prefetched with the tabs): "Recent" paints on the first frame, refreshes on focus.
  const demo = useMemo(
    () =>
      workers
        .filter((w) => w.id === 'w12' || w.id === 'w11')
        .map((w) => ({
          id: w.id,
          name: w.name,
          initials: w.initials,
          role: 'worker',
          jobTitle: w.role,
          branchId: w.branchId,
          branchName: w.branch,
          deptId: w.deptId,
          deptName: '',
          email: w.email,
          active: true,
          workMode: w.mode,
        })) as OrgPerson[],
    [],
  );
  useSwrFocus({
    key: teamDirKey('ceo'),
    load: () => loadTeamDirectory('ceo'),
    tick,
    onData: (dir) => {
      setLoadError(dir.error ?? null);
      setLive(dir.live);
      setRecent(dir.live ? dir.people.slice(0, 5) : demo);
    },
    onSoftError: (dir) => setLoadError(dir.error ?? null),
  });

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="People management" href="/(ceo)/profile" replace />
      <View style={styles.banner}>
        <Icon name="shield" size={16} color={colors.teal} />
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle}>CEO / HR only</Text>
          <Text style={styles.bannerBody}>
            Promote, transfer, and remove live here — not on the worker profile. Raise actions stay on
            the profile.
          </Text>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Icon name="search" size={16} color={colors.muted} />
        <TextInput
          style={styles.search}
          placeholder="Find a person to manage"
          placeholderTextColor={colors.muted}
          value={q}
          onChangeText={setQ}
        />
      </View>

      <View style={{ gap: 10, marginBottom: 20 }}>
        {ACTIONS.map((a) => (
          <Pressable
            key={a.id}
            style={styles.action}
            onPress={() => router.push(a.route as never)}
          >
            <View style={[styles.icon, a.danger && { backgroundColor: colors.rejectedBg }]}>
              <Icon name={a.icon} size={18} color={a.danger ? colors.danger : colors.teal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionTitle, a.danger && { color: colors.danger }]}>
                {a.title}
              </Text>
              <Text style={styles.actionSub}>{a.subtitle}</Text>
            </View>
            <Icon name="chevron" size={18} color={colors.muted} />
          </Pressable>
        ))}
      </View>
      <Text style={styles.section}>Recent</Text>
      <LoadErrorState error={loadError} onRetry={retry} title="People couldn’t load" />
      {!loadError && recent.length === 0 ? (
        <Text style={styles.empty}>
          {live
            ? 'No teammates yet — invite people by email so they can sign in.'
            : 'No recent people.'}
        </Text>
      ) : (
        <ListCard>
          {recent.map((w, i) => (
            <ListRow
              key={w.id}
              title={w.name}
              subtitle={`${(w.branchName || '—').replace(' HQ', '').replace(' Hub', '').replace(' Depot', '')} · ${w.jobTitle || w.role}`}
              left={<Avatar initials={w.initials} userId={w.id} size={36} />}
              onPress={() => router.push(`/(ceo)/team/worker/${w.id}` as never)}
              last={i === recent.length - 1}
            />
          ))}
        </ListCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 14,
  },
  bannerTitle: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  bannerBody: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 4,
    lineHeight: 18,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    marginBottom: 16,
  },
  search: { flex: 1, paddingVertical: 12, fontFamily: font.regular, fontSize: 14, color: colors.ink },
  action: {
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
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  actionSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 12, lineHeight: 18 },
});
