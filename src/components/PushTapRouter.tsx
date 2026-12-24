import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import type { DemoRole } from '../utils/storage';

const handled = new Set<string>();

type Data = Record<string, unknown> | undefined;

function routeFor(role: DemoRole, data: Data): string | null {
  const base = `/(${role})`;
  const type = typeof data?.type === 'string' ? data.type : '';
  if (type === 'call') return null; // IncomingCallListener owns call pushes
  if (typeof data?.channelId === 'string' && data.channelId) return `${base}/chats/${data.channelId}`;
  if (type === 'request') return `${base}/requests`;
  if (type === 'ticket' || type === 'complaint') return `${base}/tickets`;
  if (type === 'notice' || type === 'shift') return `${base}/notifications`;
  if (type === 'invite') return role === 'hr' ? `${base}/people` : role === 'worker' ? `${base}/notifications` : `${base}/team`;
  return `${base}/notifications`;
}

/** Opens the right screen when the person taps a push notification (warm and cold start). */
export function PushTapRouter({ role }: { role: DemoRole }) {
  const router = useRouter();
  useEffect(() => {
    let sub: { remove: () => void } | null = null;
    let alive = true;
    const open = (resp: { notification?: { request?: { identifier?: string; content?: { data?: Data } } } } | null) => {
      const id = resp?.notification?.request?.identifier;
      if (!resp || !id || handled.has(id)) return;
      handled.add(id);
      const href = routeFor(role, resp.notification?.request?.content?.data);
      if (href) router.push(href as never);
    };
    void (async () => {
      try {
        const Notifications = await import('expo-notifications');
        if (!alive) return;
        sub = Notifications.addNotificationResponseReceivedListener((r) => open(r as never));
        const last = await Notifications.getLastNotificationResponseAsync();
        if (alive && last) open(last as never);
      } catch {
        // notifications unavailable (Expo Go / web)
      }
    })();
    return () => {
      alive = false;
      sub?.remove();
    };
  }, [role, router]);
  return null;
}
