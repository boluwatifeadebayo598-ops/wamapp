import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { getAuthUserId } from '../lib/session';
import {
  defaultCacheable,
  getSwrScope,
  setSwrScope,
  swrFetch,
  swrPeek,
  swrReadPersisted,
} from '../utils/swrCache';
import { perfLog, perfNow } from '../utils/perf';

type Options<T> = {
  /** Cache key, e.g. 'req.org'. Scoped per signed-in user automatically. */
  key: string;
  load: () => Promise<T>;
  /** Called with cached data first (cached = true) and then with the live result (cached = false). */
  onData: (data: T, cached: boolean) => void;
  /** Live load failed (result had `error`) while cached data is already on screen: keep the data, show the banner. */
  onSoftError?: (data: T) => void;
  /** Bump to force a refetch (the `tick` from useLoadError). */
  tick?: number;
  /** How long a loaded list counts as fresh when nothing was written (default 30 s). */
  staleMs?: number;
  cacheable?: (data: T) => boolean;
};

/**
 * Drop-in replacement for the "setLoading(true); load().then(set…)" focus effect.
 *  - cached list (memory, then device storage) is painted immediately; `loading` is true ONLY when there is nothing to paint
 *  - the memory copy is applied DURING the first render (a render-phase state update of this same component), so the very
 *    first frame already shows the list: no empty-state flash, no spinner
 *  - the live request is skipped while the memory copy is fresh and nothing was written meanwhile
 *  - the same request is never fired twice at once (screen + prefetch share it)
 */
export function useSwrFocus<T>(opts: Options<T>): { loading: boolean } {
  const [loading, setLoading] = useState(() => swrPeek<T>(opts.key) == null);
  const ref = useRef(opts);
  ref.current = opts;
  const lastTick = useRef(opts.tick ?? 0);
  const seededKey = useRef<string | null>(null);

  // First render for this key: paint the memory copy straight away.
  if (seededKey.current !== opts.key) {
    seededKey.current = opts.key;
    const hit = swrPeek<T>(opts.key, opts.staleMs);
    if (hit) {
      opts.onData(hit.value, true);
    }
  }

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const o = ref.current;
      const forced = (o.tick ?? 0) !== lastTick.current;
      lastTick.current = o.tick ?? 0;
      let shown = false;
      let liveDone = false;
      const t0 = perfNow();

      void (async () => {
        if (!getSwrScope()) {
          const uid = await getAuthUserId();
          if (uid) setSwrScope(uid);
        }
        if (!active) return;

        let fresh = false;
        const hit = swrPeek<T>(o.key, o.staleMs);
        if (hit) {
          shown = true;
          fresh = hit.fresh && !forced;
          // Already painted during render the first time; re-apply so a newer cache (prefetch finished) wins.
          ref.current.onData(hit.value, true);
          setLoading(false);
          perfLog(o.key, 'first-paint cached', t0);
        } else {
          void swrReadPersisted<T>(o.key).then((stored) => {
            if (!active || shown || liveDone || stored == null) return;
            shown = true;
            ref.current.onData(stored, true);
            setLoading(false);
            perfLog(o.key, 'first-paint cached(device)', t0);
          });
        }
        if (fresh) return;

        const ok = o.cacheable ?? defaultCacheable;
        const tNet = perfNow();
        let live: T;
        try {
          live = await swrFetch(o.key, o.load, ok);
        } catch (err) {
          // a loader that throws must never leave the screen on a spinner for ever (loaders normally return { error })
          console.warn(`useSwrFocus ${o.key}`, err instanceof Error ? err.message : err);
          liveDone = true;
          if (active) setLoading(false);
          return;
        }
        liveDone = true;
        perfLog(o.key, shown ? 'network(background)' : 'first-paint live', shown ? tNet : t0);
        if (!active) return;
        if (shown && !ok(live) && ref.current.onSoftError) {
          ref.current.onSoftError(live);
        } else {
          ref.current.onData(live, false);
        }
        setLoading(false);
      })();

      return () => {
        active = false;
      };
    }, [opts.key, opts.tick]),
  );

  return { loading };
}
