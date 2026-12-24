import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { perfLog, perfNow } from '../utils/perf';

type Options<T> = {
  /** Used for the timing log and to restart when the screen is reused for another record. */
  id: string;
  label: string;
  /** Synchronous lookup in lists that are already cached: the tapped row paints on the first frame. */
  seed: () => T | null;
  /** The real (slower) fetch. Runs in the background when a seed exists. Returns null when it found nothing / failed. */
  load: () => Promise<T | null>;
};

/**
 * Detail screens: show the already-loaded list row immediately, refine from the server behind it.
 *  - `loading` is true ONLY when there is nothing to show (no cached row)
 *  - a failed / empty refresh never wipes a row that is already on screen
 *  - `setItem` is for optimistic updates after the user acts (Approve, Acknowledge, …)
 */
export function useCachedDetail<T>(opts: Options<T>): {
  item: T | null;
  loading: boolean;
  setItem: (next: T | null) => void;
  refresh: () => void;
} {
  const first = useRef<{ id: string; v: T | null } | null>(null);
  if (!first.current || first.current.id !== opts.id) first.current = { id: opts.id, v: opts.seed() };
  const [item, setItemState] = useState<T | null>(first.current.v);
  const [loading, setLoading] = useState(first.current.v == null);
  const [tick, setTick] = useState(0);
  const ref = useRef(opts);
  ref.current = opts;
  const lastId = useRef(opts.id);
  if (lastId.current !== opts.id) {
    lastId.current = opts.id;
    setItemState(first.current.v);
    setLoading(first.current.v == null);
  }

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const t0 = perfNow();
      const seeded = ref.current.seed();
      if (seeded) {
        setItemState((cur) => cur ?? seeded);
        setLoading(false);
        perfLog(`detail.${ref.current.label}`, 'first-paint cached', t0);
      }
      void ref.current.load().then((next) => {
        if (!active) return;
        perfLog(`detail.${ref.current.label}`, seeded ? 'network(background)' : 'first-paint live', t0);
        if (next) setItemState(next);
        else if (!seeded) setItemState(null);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [opts.id, tick]),
  );

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { item, loading, setItem: setItemState, refresh };
}
