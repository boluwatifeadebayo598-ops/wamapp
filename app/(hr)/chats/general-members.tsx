import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Avatar, Screen, ScreenHeader } from '../../../src/components';
import { hrWorkers } from '../../../src/data/mock';
import { listOrgPeople, type OrgPerson } from '../../../src/lib/people';
import { colors, font, radius } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabKeys';

type Row = { id: string; name: string; initials: string; role: string; branch: string };

export default function GeneralMembers() {
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [liveRows, setLiveRows] = useState<Row[] | null>(null);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  // Cached (and prefetched) company list: paints on the first frame, refreshes on focus.
  useSwrFocus({
    key: TAB_KEYS.generalMembers,
    load: () => listOrgPeople({ scopeAll: true }),
    tick,
    onData: ({ people, live: isLive, error }) => {
      setLoadError(error ?? null);
      setLive(isLive);
      setReady(true);
      if (!isLive) return;
      setLiveRows(
        people.map((p: OrgPerson) => ({
          id: p.id,
          name: p.name,
          initials: p.initials,
          role: p.jobTitle,
          branch: p.branchName,
        })),
      );
    },
    onSoftError: ({ error }) => setLoadError(error ?? null),
  });

  const rows: Row[] = live
    ? (liveRows ?? [])
    : ready
      ? hrWorkers().map((w) => ({
          id: w.id,
          name: w.name,
          initials: w.initials,
          role: w.role,
          branch: w.branch,
        }))
      : [];

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="General members" />
      <Text style={styles.h}>General members</Text>
      <Text style={styles.p}>
        Compulsory channel · everyone auto-joins · cannot leave
      </Text>
      <View style={{ gap: 8, marginTop: 12 }}>
        <LoadErrorState error={loadError} onRetry={retry} title="People couldn’t load" />
        {!loadError && rows.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No people in this organisation yet.' : ready ? 'No members.' : 'Loading…'}
          </Text>
        ) : null}
        {rows.map((w) => (
          <View key={w.id} style={styles.row}>
            <Avatar initials={w.initials} userId={w.id} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{w.name}</Text>
              <Text style={styles.meta}>
                {w.role} · {w.branch}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
  },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 8 },
});
