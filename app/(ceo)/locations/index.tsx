import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Chip, Screen, ScreenHeader } from '../../../src/components';
import { useOrg } from '../../../src/context/OrgContext';
import { branches } from '../../../src/data/mock';
import {
  listBranchesForLocations,
  type LocationBranch,
} from '../../../src/lib/structure';
import { colors, font, radius } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabKeys';

type Row = {
  id: string;
  name: string;
  meta: string;
  /** State · Region line (State / Regional managers are scoped by these). */
  geo: string;
  manager: string;
  coordsSet: boolean;
};

export default function LocationSettings() {
  const router = useRouter();
  const { hasRemotes } = useOrg();
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  // Cached (prefetched) branch list: paints on the first frame, refreshes on focus.
  useSwrFocus({
    key: TAB_KEYS.locations,
    load: listBranchesForLocations,
    tick,
    onData: ({ branches: liveBranches, live: isLive, error }) => {
      setLoadError(error ?? null);
      setLive(isLive);
      setReady(true);
      if (isLive) {
        setRows(
          liveBranches.map((b: LocationBranch) => {
            const coordsSet = b.lat != null && b.lng != null;
            return {
              id: b.id,
              name: b.name,
              meta: coordsSet
                ? `${Number(b.lat).toFixed(4)}, ${Number(b.lng).toFixed(4)}`
                : 'Coordinates missing',
              geo: [b.state, b.region].filter(Boolean).join(' · ') || 'No state / region set',
              manager: b.managerName ?? 'No branch manager',
              coordsSet,
            };
          }),
        );
      } else {
        setRows(
          branches.map((b) => ({
            id: b.id,
            name: `${b.name} · ${b.countryCode}`,
            meta: b.coordsSet
              ? `${b.coords.lat.toFixed(4)}, ${b.coords.lng.toFixed(4)}`
              : 'Coordinates missing',
            geo: '',
            manager: '',
            coordsSet: b.coordsSet,
          })),
        );
      }
    },
    onSoftError: ({ error }) => setLoadError(error ?? null),
  });

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Location settings" href="/(ceo)/profile" replace />
      <Text style={styles.h}>Location settings</Text>
      <Text style={styles.p}>
        {live ? 'Branch coordinates for geofencing · live' : 'Branch coordinates for geofencing'}
      </Text>
      {hasRemotes ? (
        <Pressable
          style={styles.remoteBanner}
          onPress={() => router.push('/(ceo)/locations/remote-pending')}
        >
          <Text style={styles.remoteTitle}>Remote pending approvals</Text>
          <Text style={styles.remoteBody}>Review worker-submitted locations →</Text>
        </Pressable>
      ) : null}
      <View style={{ gap: 10, marginTop: 8 }}>
        {!ready ? <Text style={styles.empty}>Loading…</Text> : null}
        <LoadErrorState error={loadError} onRetry={retry} title="Branches couldn’t load" />
        {ready && !loadError && rows.length === 0 ? (
          <Text style={styles.empty}>
            {live ? 'No branches yet — create one in Structure.' : 'No branches.'}
          </Text>
        ) : null}
        {rows.map((b) => (
          <Pressable
            key={b.id}
            style={styles.card}
            onPress={() =>
              router.push({ pathname: '/(ceo)/locations/edit', params: { branchId: b.id } })
            }
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{b.name}</Text>
              <Text style={styles.meta}>{b.meta}</Text>
              {live ? <Text style={styles.meta}>{b.geo}</Text> : null}
              {live ? <Text style={styles.meta}>Manager: {b.manager}</Text> : null}
            </View>
            <Chip
              label={b.coordsSet ? 'Set' : 'Missing'}
              tone={b.coordsSet ? 'success' : 'warning'}
            />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 12 },
  remoteBanner: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 8,
  },
  remoteTitle: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  remoteBody: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  title: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 8 },
});
