import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { loadHomeDashboard, type DashboardRole, type HomeDashboard } from '../lib/dashboard';
import { blankDisplayMe, loadDisplayMe, type DisplayMe } from '../lib/me';
import { TAB_KEYS } from '../lib/tabKeys';
import { prefetchTabData } from '../lib/tabData';
import { useSwrFocus } from './useSwrFocus';

type DemoMe = Parameters<typeof loadDisplayMe>[0];

/**
 * Home screens: dashboard numbers and "me" come from the stale-while-revalidate cache.
 * Coming back to Home paints the last values on the first frame (no zero → real number flip, no spinner) and
 * refreshes behind them; the post-login prefetch means even the first visit is usually already filled.
 */
export function useHomeData(role: DashboardRole, demo: DemoMe): {
  dash: HomeDashboard | null;
  me: DisplayMe;
  meReady: boolean;
} {
  const [dash, setDash] = useState<HomeDashboard | null>(null);
  const [me, setMe] = useState<DisplayMe>(blankDisplayMe());
  const [meReady, setMeReady] = useState(false);

  useSwrFocus<HomeDashboard>({
    key: TAB_KEYS.homeDash(role),
    load: () => loadHomeDashboard(role),
    staleMs: 20_000,
    onData: setDash,
  });
  useSwrFocus<DisplayMe>({
    key: TAB_KEYS.homeMe,
    load: () => loadDisplayMe(demo),
    staleMs: 20_000,
    onData: (next) => {
      setMe(next);
      setMeReady(true);
    },
  });

  // Back on Home: quietly top up every other tab's cache (throttled, parallel, skips fresh keys) so the next tab opens warm.
  useFocusEffect(
    useCallback(() => {
      void prefetchTabData(role, { minGapMs: 20_000 }).catch(() => undefined);
    }, [role]),
  );

  return { dash, me, meReady };
}
