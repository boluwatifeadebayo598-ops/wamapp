import { useCallback, useEffect, useRef } from 'react';
import type { Href } from 'expo-router';

/** Right/bottom gutter that keeps primary buttons clear of the floating blue
 *  expo-dev-client "tools" gear (dev builds only; it floats over the right
 *  edge and can't be removed from JS). 0 in release builds. */
export const DEV_TOOLS_GUTTER = __DEV__ ? 56 : 0;

type R = {
  dismissTo: (href: Href) => void;
  replace: (href: Href) => void;
};

/**
 * `router.dismissTo` for "Done / Back to list" buttons on confirmation
 * screens. dismissTo silently does nothing on native when the target isn't
 * found in the current stack (reported as "Done doesn't respond"), so if this
 * screen is still mounted shortly after, fall back to a plain replace to the
 * same list. Never throws.
 */
export function useDismissTo(router: R) {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return useCallback(
    (href: Href) => {
      try {
        router.dismissTo(href);
      } catch {
        try {
          router.replace(href);
        } catch {
          /* nothing else to try */
        }
        return;
      }
      setTimeout(() => {
        if (!alive.current) return;
        try {
          router.replace(href);
        } catch {
          /* ignore */
        }
      }, 900);
    },
    [router],
  );
}
