import { getAuthUserId, hasLiveSession } from './session';
import { supabase, supabaseConfigured } from './supabase';
import { friendlyLoadError } from './loadError';
import { refreshTabBadges } from './tabBadges';
import { dayKeyOf, formatDay } from './orgTime';

export type AppNotificationKind = 'chat' | 'request' | 'ticket' | 'call' | 'notice' | 'system' | 'invite' | 'shift' | 'location';

export type AppNotification = {
  id: string;
  kind: AppNotificationKind;
  title: string;
  body: string;
  data: Record<string, unknown>;
  unread: boolean;
  createdAt: string;
  /** Relative / short display time */
  at: string;
};

type DbRow = {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
};

export function formatAt(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDay(dayKeyOf(t) ?? ''); // company time (SQL 063)
}

function mapRow(row: DbRow): AppNotification {
  return {
    id: row.id,
    kind: (row.kind as AppNotificationKind) || 'system',
    title: row.title,
    body: row.body,
    data: row.data ?? {},
    unread: !row.read_at,
    createdAt: row.created_at,
    at: formatAt(row.created_at),
  };
}

export async function listMyNotifications(limit = 50): Promise<{
  items: AppNotification[];
  usedLive: boolean;
  error?: string;
}> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { items: [], usedLive: false };
  }
  const uid = await getAuthUserId();
  if (!uid) return { items: [], usedLive: true, error: 'Not signed in' };

  const { data, error } = await supabase
    .from('notifications')
    .select('id, kind, title, body, data, read_at, created_at')
    .eq('user_id', uid)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    // Table may not be applied yet
    return { items: [], usedLive: true, error: friendlyLoadError(error.message) };
  }
  return {
    items: ((data ?? []) as DbRow[]).map(mapRow),
    usedLive: true,
  };
}

export async function markNotificationRead(id: string): Promise<void> {
  if (!supabaseConfigured || !(await hasLiveSession())) return;
  const { error } = await supabase.rpc('mark_notification_read', { p_id: id });
  if (error) {
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id);
  }
  void refreshTabBadges();
}

export async function markAllNotificationsRead(): Promise<void> {
  if (!supabaseConfigured || !(await hasLiveSession())) return;
  const { error } = await supabase.rpc('mark_all_notifications_read');
  if (error) {
    const uid = await getAuthUserId();
    if (!uid) return;
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', uid)
      .is('read_at', null);
  }
  void refreshTabBadges();
}

/** Bell list as one cacheable bundle (screen + post-login prefetch share it). */
export type NotificationsBundle = { live: boolean; items: AppNotification[]; error?: string };

export async function loadNotificationsBundle(): Promise<NotificationsBundle> {
  const res = await listMyNotifications();
  return { live: res.usedLive, items: res.items, error: res.error };
}
