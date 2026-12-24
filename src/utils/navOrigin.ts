import { firstParam } from './params';
import { setIssueFromHome } from './hrNav';

/**
 * Home QA rule: open with pushFromHome (from=home). Destination Back/ScreenHeader
 * must honor from=home → role Home. Never router.replace to a tab root on blur —
 * tabPress-only resets are fine. Nested flags (e.g. issueFromHome) are backups
 * when stack/tab switches drop params.
 */

/** True when this screen was opened from a Home quick action / pulse that set from=home. */
export function isFromHome(from: string | string[] | undefined): boolean {
  return firstParam(from) === 'home';
}

type Pushable = {
  push: (href: never) => void;
};

/**
 * Navigate from Home quick actions so destination Back returns to role Home.
 * Passes `from=home` (origin wins over tab-root defaults).
 */
export function pushFromHome(
  router: Pushable,
  pathname: string,
  extraParams?: Record<string, string>,
) {
  if (pathname.includes('/tickets/issue')) {
    setIssueFromHome(true);
  }
  router.push({
    pathname: pathname as never,
    params: { from: 'home', ...extraParams },
  } as never);
}
