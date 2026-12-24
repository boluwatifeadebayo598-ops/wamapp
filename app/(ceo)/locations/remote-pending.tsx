import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Avatar, Chip, Icon, Screen, ScreenHeader } from '../../../src/components';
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

export default function RemotePending() {
  const router = useRouter();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('pending');
  const [rows, setRows] = useState<RemotePendingItem[]>([]);
  const [live, setLive] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  const { loading } = useSwrFocus({
    key: 'remotes.ceo',
    load: () => loadRemoteList(),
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

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Remote locations" href="/(ceo)/locations" homeHref="/(ceo)/home" />
      <View style={styles.banner}>
        <Icon name="map" size={16} color={colors.teal} />
        <View style={{ flex: 1 }}>
          <Text style={styles.bannerTitle}>
            {live ? 'Remote day, lateness & home location' : 'Pending approval'}
          </Text>
          <Text style={styles.bannerBody}>
            {live
              ? 'HR/Admin and you (CEO) can approve or reject these requests. Tap one to review.'
              : 'Remote workers submit coords/address on first login before their dashboard. Demo queue below.'}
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
            ? `No ${filter} remote/lateness requests yet.`
            : filter !== 'pending'
              ? `No ${filter} remotes.`
              : 'No pending remotes.'}
        </Text>
      ) : (
        <View style={{ gap: 10 }}>
          {filtered.map((r) => (
            <Pressable
              key={r.id}
              style={styles.card}
              onPress={() =>
                router.push({
                  pathname: '/(ceo)/locations/remote-review',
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
                  <Text style={styles.meta}>{r.type} · Worker</Text>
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
  banner: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 14,
  },
  bannerTitle: { fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  bannerBody: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  chipOn: { backgroundColor: colors.teal },
  chipSoft: { backgroundColor: colors.soft },
  chipText: { fontFamily: font.semibold, fontSize: 12, color: colors.muted },
  chipTextOn: { color: '#fff' },
  empty: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 8 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  top: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { fontFamily: font.semibold, fontSize: 15, color: colors.ink, flex: 1 },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  addr: { fontFamily: font.medium, fontSize: 13, color: colors.ink, marginTop: 10 },
  coords: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 4 },
});
