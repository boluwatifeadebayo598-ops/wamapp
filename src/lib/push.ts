import { getActiveChat } from './activeChat';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getAuthUserId, getMyProfile, hasLiveSession } from './session';
import { supabase, supabaseConfigured } from './supabase';

export type PushRegisterResult = {
  ok: boolean;
  token?: string;
  usedLive: boolean;
  error?: string;
  skipped?: boolean;
};

export type NotifyResult = {
  ok: boolean;
  usedLive: boolean;
  sent?: number;
  error?: string;
  skipped?: boolean;
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

let Notifications: typeof import('expo-notifications') | null = null;
let registeredOnce = false;

async function loadNotifications() {
  if (Notifications) return Notifications;
  try {
    Notifications = await import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        // I am looking at this very chat: no banner, no sound, nothing in the list for its messages
        const d = (notification?.request?.content?.data ?? {}) as { type?: string; channelId?: string };
        if (d.type === 'chat' && d.channelId && d.channelId === getActiveChat()) {
          return { shouldShowAlert: false, shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: false };
        }
        return {
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
        };
      },
    });
    if (Platform.OS === 'android') {
      // Android 8+ needs a channel, and Android 13+ will not even show the permission prompt until one exists.
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Wamapp',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#0F6B5C',
      }).catch(() => undefined);
    }
    return Notifications;
  } catch (err) {
    console.warn('expo-notifications unavailable', err);
    return null;
  }
}

/** Request permission + obtain Expo push token; store via register_push_token RPC. */
export async function registerPushTokenForSession(): Promise<PushRegisterResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, skipped: true, error: 'No live session' };
  }

  const uid = await getAuthUserId();
  if (!uid) return { ok: false, usedLive: true, skipped: true, error: 'Not signed in' };

  const mod = await loadNotifications();
  if (!mod) {
    return { ok: false, usedLive: true, skipped: true, error: 'Notifications module missing' };
  }

  try {
    // Simulators often cannot obtain a real Expo push token
    if (Platform.OS === 'web') {
      return { ok: false, usedLive: true, skipped: true, error: 'Push not supported on web' };
    }

    const { status: existing } = await mod.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await mod.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return { ok: false, usedLive: true, skipped: true, error: 'Permission denied' };
    }

    const projectId =
      Constants.easConfig?.projectId ??
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas
        ?.projectId;

    if (!projectId) {
      return {
        ok: false,
        usedLive: true,
        error:
          'Missing Expo projectId (app.json extra.eas.projectId). Required for Expo push tokens.',
      };
    }

    const tokenRes = await mod.getExpoPushTokenAsync({ projectId });
    const token = tokenRes.data;
    if (!token) {
      return {
        ok: false,
        usedLive: true,
        error: 'No Expo push token (use a physical device; simulators are unreliable).',
      };
    }

    const profile = await getMyProfile();
    const platform = Platform.OS;
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: platform,
      p_device_name: Constants.deviceName ?? null,
    });

    if (error) {
      // Fallback direct upsert if RPC not applied yet
      const { error: upErr } = await supabase.from('push_tokens').upsert(
        {
          user_id: uid,
          org_id: profile?.org_id ?? null,
          token,
          platform,
          active: true,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'token' },
      );
      if (upErr) return { ok: false, usedLive: true, error: upErr.message };
    }

    registeredOnce = true;
    return { ok: true, usedLive: true, token };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Push register failed';
    return { ok: false, usedLive: true, error: message };
  }
}

/**
 * Sign-out: stop pushes for THIS device. Without this the previous person kept receiving
 * their notifications on a phone they had already signed out of (shared / handed-over devices).
 * Best effort: never blocks sign-out.
 */
export async function unregisterPushTokenForDevice(): Promise<void> {
  registeredOnce = false;
  try {
    if (!supabaseConfigured || Platform.OS === 'web' || !(await hasLiveSession())) return;
    const mod = await loadNotifications();
    if (!mod) return;
    const { status } = await mod.getPermissionsAsync();
    if (status !== 'granted') return;
    const projectId =
      Constants.easConfig?.projectId ??
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    if (!projectId) return;
    const tokenRes = await mod.getExpoPushTokenAsync({ projectId });
    const token = tokenRes.data;
    if (!token) return;
    const uid = await getAuthUserId();
    if (!uid) return;
    await supabase.from('push_tokens').delete().eq('token', token).eq('user_id', uid);
  } catch {
    // non-fatal
  }
}

/** Idempotent: register once per app session when live. */
export async function ensurePushRegistered(): Promise<void> {
  if (registeredOnce) return;
  const res = await registerPushTokenForSession();
  if (res.ok) registeredOnce = true;
  else if (res.error && !res.skipped) console.warn('push register', res.error);
}

/**
 * Enqueue in-app notifications + deliver Expo push to peers.
 * Prefers Edge Function `send-push`; falls back to client → Expo Push API
 * after `enqueue_notifications` returns tokens (needs SQL 023 applied).
 *
 * Expo Go: in-app bell rows are the guaranteed path (023). Remote OS banners
 * need a physical device + stored Expo push token; push HTTP failures do not
 * undo bell rows (ok stays true).
 */
export async function notifyUsers(input: {
  userIds: string[];
  kind: 'chat' | 'request' | 'ticket' | 'call' | 'notice' | 'system' | 'invite' | 'shift' | 'location';
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<NotifyResult> {
  const userIds = [...new Set(input.userIds.filter(Boolean))];
  if (!userIds.length) return { ok: true, usedLive: false, skipped: true, sent: 0 };

  if (!supabaseConfigured || !(await hasLiveSession())) {
    return { ok: false, usedLive: false, skipped: true, error: 'No live session' };
  }

  // Try Edge Function first
  try {
    const { data, error } = await supabase.functions.invoke('send-push', {
      body: {
        userIds,
        kind: input.kind,
        title: input.title,
        body: input.body,
        data: input.data ?? {},
      },
    });
    if (!error && data && (data as { ok?: boolean }).ok !== false) {
      const sent = typeof (data as { sent?: number }).sent === 'number' ? (data as { sent: number }).sent : 0;
      return { ok: true, usedLive: true, sent };
    }
  } catch {
    // Fall through to client path
  }

  // Client path: enqueue rows + Expo HTTP
  const { data: tokenRows, error: rpcErr } = await supabase.rpc('enqueue_notifications', {
    p_user_ids: userIds,
    p_kind: input.kind,
    p_title: input.title,
    p_body: input.body,
    p_data: input.data ?? {},
  });

  if (rpcErr) {
    return {
      ok: false,
      usedLive: true,
      error:
        rpcErr.message.includes('enqueue_notifications') || rpcErr.code === 'PGRST202'
          ? 'Notifications SQL not applied yet (run supabase/migrations/023_notifications.sql).'
          : rpcErr.message,
    };
  }

  const tokens = ((tokenRows as { user_id: string; token: string }[] | null) ?? [])
    .map((r) => r.token)
    .filter(Boolean);

  if (!tokens.length) {
    return {
      ok: true,
      usedLive: true,
      sent: 0,
      skipped: true,
      error: 'No active push tokens for recipients (they must open the app on a physical device once).',
    };
  }

  // Bell rows were inserted by enqueue_notifications above — treat that as success
  // for Expo Go. Remote Expo push is best-effort (needs physical device + tokens).
  const sent = await sendExpoPush({
    tokens,
    title: input.title,
    body: input.body,
    data: input.data,
  });
  if (!sent) {
    return {
      ok: true,
      usedLive: true,
      sent: 0,
      error: 'In-app bell saved; push delivery failed or was rejected by Expo.',
    };
  }
  return { ok: true, usedLive: true, sent };
}

/** Deliver an Expo push to already-resolved tokens (best-effort; bell rows are the guaranteed path). */
export async function sendExpoPush(input: {
  tokens: string[];
  title: string;
  body: string;
  data?: Record<string, unknown>;
}): Promise<number> {
  const tokens = [...new Set(input.tokens.filter(Boolean))];
  if (!tokens.length) return 0;
  try {
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(
        tokens.map((to) => ({
          to,
          sound: 'default' as const,
          channelId: 'default',
          title: input.title,
          body: input.body,
          data: input.data ?? {},
        })),
      ),
    });
    return res.ok ? tokens.length : 0;
  } catch (err) {
    console.warn('Expo push', err);
    return 0;
  }
}

/** Active ids among the given user ids (removed / deactivated people are dropped). */
export async function filterActiveUserIds(ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('id, active')
    .in('id', unique);
  if (error || !data) return unique; // tolerate: server-side checks still apply
  return data.filter((r) => (r as { active?: boolean | null }).active !== false).map((r) => r.id as string);
}

/** Resolve chat peer user ids (excluding me and anyone who was removed). */
export async function listChannelPeerIds(channelId: string): Promise<string[]> {
  const uid = await getAuthUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from('chat_members')
    .select('user_id')
    .eq('channel_id', channelId);
  if (error || !data) return [];
  const ids = data.map((r) => r.user_id as string).filter((id) => id && id !== uid);
  return filterActiveUserIds(ids);
}

/**
 * Who should hear about a new request from `workerId`:
 * active HR of the worker's own branch, else the CEO(s), else any active org HR.
 * Uses `request_approver_ids` (035); falls back to the same rule on the client.
 */
export async function listOrgHrIds(workerId?: string): Promise<string[]> {
  const profile = await getMyProfile();
  if (!profile?.org_id) return [];
  const worker = workerId ?? profile.id;

  const { data: rpcData, error: rpcErr } = await supabase.rpc('request_approver_ids', {
    p_worker_id: worker,
  });
  if (!rpcErr && Array.isArray(rpcData)) return rpcData as string[];

  // Fallback before 035: same rule, client side.
  let branchId: string | null = profile.branch_id;
  if (worker !== profile.id) {
    const { data: w } = await supabase
      .from('profiles')
      .select('branch_id')
      .eq('id', worker)
      .maybeSingle();
    branchId = (w?.branch_id as string | null | undefined) ?? null;
  }
  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, branch_id, active')
    .eq('org_id', profile.org_id)
    .in('role', ['hr', 'ceo']);
  if (error || !data) return [];
  const live = data.filter(
    (r) => (r as { active?: boolean | null }).active !== false && (r.id as string) !== worker,
  );
  const sameBranch = live.filter(
    (r) => r.role === 'hr' && ((r.branch_id as string | null) ?? null) === (branchId ?? null),
  );
  if (sameBranch.length) return sameBranch.map((r) => r.id as string);
  const ceos = live.filter((r) => r.role === 'ceo');
  if (ceos.length) return ceos.map((r) => r.id as string);
  return live.filter((r) => r.role === 'hr').map((r) => r.id as string);
}

/**
 * Everyone who can SEE a new request (HR/Admin, CEO and the managers whose scope covers the worker).
 * SQL 052 `request_notify_ids`; before 052 only the old approver rule (`listOrgHrIds`).
 */
export async function listRequestNotifyIds(workerId?: string): Promise<string[]> {
  const profile = await getMyProfile();
  const worker = workerId ?? profile?.id;
  if (!worker) return [];
  const { data, error } = await supabase.rpc('request_notify_ids', { p_worker: worker });
  if (!error && Array.isArray(data)) return data as string[];
  return listOrgHrIds(worker);
}

/** Who should hear about a complaint (hr = sender's branch HR, ceo, hod, bm, both). */
export async function listComplaintRecipientIds(
  fromId: string,
  directedTo: string,
): Promise<string[]> {
  const { data, error } = await supabase.rpc('complaint_recipient_ids', {
    p_from: fromId,
    p_directed: directedTo,
  });
  if (!error && Array.isArray(data)) return data as string[];
  // Fallback before 035: approver rule.
  if (directedTo === 'hr' || directedTo === 'both' || directedTo === 'ceo') {
    return listOrgHrIds(fromId);
  }
  return [];
}

/**
 * Optional local notification for demo when app focuses a screen.
 * Prefer real token storage; remote FCM/APNs send needs Edge Function or Expo push path above.
 */
export async function showLocalDemoNotification(title: string, body: string): Promise<void> {
  const mod = await loadNotifications();
  if (!mod) return;
  try {
    await mod.scheduleNotificationAsync({
      content: { title, body },
      trigger: null,
    });
  } catch (err) {
    console.warn('local notification', err);
  }
}
