import React, { useCallback, useMemo, useState } from 'react';
import { useSwrFocus } from '../hooks/useSwrFocus';
import { TAB_KEYS } from '../lib/tabKeys';
import { markSwrDirty, swrUpdate } from '../utils/swrCache';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon, IconName } from './Icon';
import { LoadErrorState } from './LoadErrorState';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { SegmentedControl } from './SegmentedControl';
import type { AppNotification } from '../lib/notifications';
import {
  formatAt,
  loadNotificationsBundle,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationsBundle,
} from '../lib/notifications';
import { colors, font, radius, shadow } from '../theme/tokens';

type Filter = 'all' | 'requests' | 'tickets';

export type NotificationsScreenProps = {
  /** e.g. "/(worker)/home" */
  homeHref: string;
  /** Role route prefix e.g. "/(worker)" */
  base: string;
  /** Demo fixtures when not live */
  demoItems?: Array<{ id: string; title: string; body: string; unread?: boolean }>;
};

function iconFor(title: string, kind?: string): { name: IconName; bg: string; fg: string } {
  const t = `${kind ?? ''} ${title}`.toLowerCase();
  if (t.includes('ticket') || t.includes('contest'))
    return { name: 'ticket', bg: colors.softDanger, fg: colors.danger };
  if (t.includes('leave') || t.includes('request') || t.includes('lateness') || t.includes('approval'))
    return { name: 'clipboard', bg: colors.softGold, fg: colors.warning };
  if (t.includes('complaint'))
    return { name: 'alert', bg: colors.softOrange, fg: colors.warning };
  if (t.includes('message') || t.includes('chat') || kind === 'chat')
    return { name: 'chat', bg: colors.soft, fg: colors.teal };
  if (t.includes('call') || kind === 'call')
    return { name: 'phone', bg: colors.soft, fg: colors.teal };
  if (t.includes('notice'))
    return { name: 'megaphone', bg: colors.soft, fg: colors.teal };
  return { name: 'bell', bg: colors.soft, fg: colors.teal };
}

function matchesFilter(n: { title: string; body: string; kind?: string }, seg: Filter): boolean {
  if (seg === 'all') return true;
  const blob = `${n.kind ?? ''} ${n.title} ${n.body}`;
  if (seg === 'requests') {
    return /leave|request|approval|advance|remote|activation|lateness|away/i.test(blob)
      || n.kind === 'request';
  }
  return /ticket|complaint|contest|notice/i.test(blob) || n.kind === 'ticket';
}

export function NotificationsScreen({ homeHref, base, demoItems = [] }: NotificationsScreenProps) {
  const router = useRouter();
  const [live, setLive] = useState(false);
  const [liveItems, setLiveItems] = useState<AppNotification[]>([]);
  const [liveError, setLiveError] = useState<string | undefined>();
  const [seg, setSeg] = useState<Filter>('all');
  const [tick, setTick] = useState(0);

  // Cached bell list: opens on the first frame with the last items, refreshes behind them (spinner only on the very first open).
  const { loading } = useSwrFocus<NotificationsBundle>({
    key: TAB_KEYS.notifications,
    load: loadNotificationsBundle,
    staleMs: 10_000,
    tick,
    onData: (d) => {
      setLive(d.live);
      setLiveItems(d.items);
      setLiveError(d.error);
    },
    onSoftError: (d) => setLiveError(d.error),
  });
  const reload = useCallback(() => {
    markSwrDirty();
    setTick((t) => t + 1);
  }, []);
  const patchCache = (fn: (items: AppNotification[]) => AppNotification[]) => {
    swrUpdate<NotificationsBundle>(TAB_KEYS.notifications, (cur) => ({ ...cur, items: fn(cur.items) }));
  };

  const list = useMemo(() => {
    if (live) {
      return liveItems.filter((n) => matchesFilter(n, seg));
    }
    const source = demoItems.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      unread: Boolean(n.unread),
      kind: undefined as string | undefined,
      at: '',
    }));
    return source.filter((n) => matchesFilter(n, seg));
  }, [live, liveItems, demoItems, seg]);

  const onPressItem = (n: {
    id: string;
    title: string;
    body: string;
    kind?: string;
    data?: Record<string, unknown>;
    unread?: boolean;
  }) => {
    if (live && n.unread) {
      void markNotificationRead(n.id);
      setLiveItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, unread: false } : x)));
      patchCache((items) => items.map((x) => (x.id === n.id ? { ...x, unread: false } : x)));
    }

    const channelId = typeof n.data?.channelId === 'string' ? n.data.channelId : undefined;
    const t = `${n.kind ?? ''} ${n.title} ${n.body}`.toLowerCase();

    if (n.kind === 'chat' || t.includes('message') || channelId) {
      if (channelId) router.push(`${base}/chats/${channelId}` as never);
      else router.push(`${base}/chats` as never);
      return;
    }
    if (n.kind === 'request' || n.kind === 'location' || /leave|request|approval|lateness|advance/.test(t)) {
      router.push(`${base}/requests` as never);
      return;
    }
    if (n.kind === 'ticket' || /ticket|contest|complaint/.test(t)) {
      router.push(`${base}/tickets` as never);
      return;
    }
    if (n.kind === 'invite') {
      router.push((base === '/(hr)' ? `${base}/people` : `${base}/team`) as never);
      return;
    }
    router.push(homeHref as never);
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Notifications" href={homeHref} />
      <SegmentedControl
        style={{ marginBottom: 14 }}
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'all', label: 'All' },
          { value: 'requests', label: 'Requests' },
          { value: 'tickets', label: 'Tickets' },
        ]}
      />
      {live && liveItems.some((n) => n.unread) ? (
        <Pressable
          accessibilityRole="button"
          style={{ alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 4, marginBottom: 6 }}
          onPress={() => {
            void markAllNotificationsRead();
            setLiveItems((prev) => prev.map((x) => ({ ...x, unread: false })));
            patchCache((items) => items.map((x) => ({ ...x, unread: false })));
          }}
        >
          <Text style={{ color: colors.teal, fontWeight: '700', fontSize: 13 }}>Mark all read</Text>
        </Pressable>
      ) : null}
      {!loading && live ? (
        <LoadErrorState
          error={liveError}
          onRetry={() => {
            reload();
          }}
          hasData={liveItems.length > 0}
          title="Notifications couldn’t load"
        />
      ) : null}
      <View style={styles.card}>
        {loading ? (
          <View style={{ padding: 24 }}>
            <ActivityIndicator color={colors.teal} />
          </View>
        ) : null}
        {!loading && list.length === 0 && !(live && liveError) ? (
          <View style={{ padding: 20 }}>
            <Text style={styles.title}>No notifications yet</Text>
            <Text style={styles.body}>
              {live
                ? 'Alerts for requests, tickets, and chat will show up here when teammates notify you.'
                : 'Nothing in this filter.'}
            </Text>
          </View>
        ) : null}
        {!loading
          ? list.map((n, i) => {
              const ic = iconFor(n.title, 'kind' in n ? (n as { kind?: string }).kind : undefined);
              const unread = Boolean(n.unread);
              return (
                <Pressable
                  key={n.id}
                  style={[styles.row, unread && styles.unread, i < list.length - 1 && styles.border]}
                  onPress={() => onPressItem(n as AppNotification)}
                >
                  <View style={[styles.iconSq, { backgroundColor: ic.bg }]}>
                    <Icon name={ic.name} size={18} color={ic.fg} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{n.title}</Text>
                    <Text style={styles.body}>{n.body}</Text>
                    {'createdAt' in n && n.createdAt ? <Text style={styles.at}>{formatAt(String(n.createdAt))}</Text> : null}
                  </View>
                  {unread ? <View style={styles.dot} /> : null}
                </Pressable>
              );
            })
          : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    ...shadow.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
  },
  unread: { backgroundColor: colors.soft },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  iconSq: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  body: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  at: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 4 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.teal,
    marginTop: 6,
  },
});
