import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
import { hrBranchName } from '../../../src/data/mock';
import {
  loadRemoteList,
  type RemotePendingItem,
} from '../../../src/lib/remotes';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { useLoadError } from '../../../src/hooks/useLoadError';

const FILTERS = [
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
] as const;

export default function HrRemotes() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('pending');
  const [rows, setRows] = useState<RemotePendingItem[]>([]);
  const [live, setLive] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  const { loading } = useSwrFocus({
    key: 'remotes.hr',
    load: () => loadRemoteList({ hrScoped: true }),
    tick,
    onData: ({ rows: next, live: isLive, error }) => {
      setLoadError(error ?? null);
      setRows(next);
      setLive(isLive);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });


  const filtered = rows.filter((r) => r.status === filter);
  const pendingCount = rows.filter((r) => r.status === 'pending').length;
  const backHref = from === 'profile' ? '/(hr)/profile' : '/(hr)/home';

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Remote locations" href={backHref} homeHref="/(hr)/home" replace />
      <View style={styles.branchPill}>
        <Text style={styles.branchPillText}>
          {live ? 'ORG · LIVE' : `${hrBranchName.toUpperCase()} · REMOTES`}
        </Text>
      </View>
      <View style={styles.banner}>
        <Icon name="map" size={16} color={colors.teal} />
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle}>
            {live ? 'Remote day & lateness' : 'Pending approval · Ikeja'}
          </Text>
          <Text style={styles.bannerBody}>
            {live
              ? 'Approve or reject Remote day and Lateness requests for your organisation.'
              : 'Remote workers linked to Ikeja HQ submit coords before their dashboard unlocks. Demo queue below.'}
          </Text>
        </View>
      </View>

      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Pressable
            key={f.id}
            onPress={() => setFilter(f.id)}
            style={[styles.chip, filter === f.id ? styles.chipOn : styles.chipSoft]}
          >
            <Text style={[styles.chipText, filter === f.id && styles.chipTextOn]}>
              {f.id === 'pending' ? `Pending ${pendingCount}` : f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 24 }} />
      ) : loadError ? (
        <LoadErrorState error={loadError} onRetry={retry} title="Requests couldn’t load" />
      ) : filtered.length === 0 ? (
        <Text style={styles.empty}>
          {live
            ? `No ${filter} remote/lateness requests.`
            : filter !== 'pending'
              ? `No ${filter} remotes.`
              : 'No pending Ikeja remotes.'}
        </Text>
      ) : (
        <View style={{ gap: 10 }}>
          {filtered.map((r) => (
            <Pressable
              key={r.id}
              style={styles.card}
              onPress={() =>
                router.push({
                  pathname: '/(hr)/remotes/review',
                  params: { id: r.id },
                })
              }
            >
              <View style={styles.top}>
                <Avatar
                  initials={r.workerName
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)}
                  userId={r.workerId}
                  size={40}
                />
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{r.workerName}</Text>
                    <Chip
                      label={r.status === 'pending' ? 'Pending' : r.status === 'approved' ? 'Approved' : 'Rejected'}
                      tone={
                        r.status === 'pending'
                          ? 'pending'
                          : r.status === 'approved'
                            ? 'success'
                            : 'rejected'
                      }
                    />
                  </View>
                  <Text style={styles.meta}>
                    {r.type}
                    {live ? '' : ' · Remote · Ikeja'}
                  </Text>
                </View>
              </View>
              <Text style={styles.addr}>{r.address}</Text>
              <Text style={styles.coords}>
                {r.coords
                  ? `${r.coords.lat.toFixed(4)}° N, ${Math.abs(r.coords.lng).toFixed(4)}° ${
                      r.coords.lng < 0 ? 'W' : 'E'
                    } · `
                  : ''}
                Submitted {r.submittedAt}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  branchPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginBottom: 12,
  },
  branchPillText: { fontFamily: font.semibold, fontSize: 10, color: colors.teal, letterSpacing: 0.6 },
  banner: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.teal,
    padding: 12,
    marginBottom: 14,
  },
  bannerTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  bannerBody: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
    lineHeight: 17,
  },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.full },
  chipSoft: { backgroundColor: colors.soft },
  chipOn: { backgroundColor: colors.teal },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.teal },
  chipTextOn: { color: '#fff' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontFamily: font.bold, fontSize: 15, color: colors.ink },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  addr: { fontFamily: font.semibold, fontSize: 13, color: colors.ink, marginTop: 12 },
  coords: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 4 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 20 },
});
