/**
 * Shared behaviour of every role's bottom tabs, so Back always returns to where the person came from.
 *
 *  - `backBehavior="history"`: when a tab's own stack has nothing to pop, Back goes to the tab the person was on before
 *    (Team → profile → Message → Back lands on the profile in Team), never straight to Home.
 *  - Stack hygiene: a screen opened from ANOTHER tab (a chat from a profile, a request from Home) may land in a cold
 *    stack without its list underneath, or sit on top of a list as a "visit". When the tab loses focus we drop those
 *    visits and rebuild the missing list root, so tapping the tab later shows its list, not a stale detail screen.
 */
export const TAB_BACK_BEHAVIOR = 'history' as const;

type StackRoute = { key: string; name: string; params?: Record<string, unknown> };
type StackState = { key: string; type?: string; routeNames?: string[]; routes: StackRoute[] };

/** Pure: which routes should a tab's stack keep once the tab is left? `null` = leave it alone. */
export function planStackCleanup(nested: StackState | undefined): { name: string; key?: string; params?: Record<string, unknown> }[] | null {
  if (!nested || nested.type !== 'stack' || !nested.routes?.length) return null;
  let keep = nested.routes.slice();
  // a visit from another tab (it carries `fromTab`) or from Home (`from=home`: Home pulses / quick actions put a Back arrow on
  // the destination, which must not stick when the tab is entered from the tab bar later) and anything opened on top of it
  const visit = keep.map((r) => !!r.params?.fromTab || r.params?.from === 'home').lastIndexOf(true);
  if (visit >= 0) keep = keep.slice(0, visit);
  const hasIndex = !!nested.routeNames?.includes('index');
  // a stack whose first screen is not its list (opened cold from elsewhere)
  const cold = hasIndex && keep.length > 0 && keep[0].name !== 'index';
  if (cold) keep = [];
  if (keep.length === nested.routes.length) return null;
  if (keep.length === 0) return hasIndex ? [{ name: 'index' }] : null;
  return keep.map((r) => ({ name: r.name, key: r.key, params: r.params }));
}

type TabNavLike = {
  getState: () => { routes: { key: string; state?: unknown }[] };
  dispatch: (a: unknown) => void;
};

/** Pure: the nested navigator state of the route with this key, searched through the whole navigation tree. */
export function findRouteState(root: unknown, key: string): StackState | undefined {
  const walk = (st: unknown): StackState | undefined => {
    const routes = (st as { routes?: { key: string; state?: unknown }[] } | undefined)?.routes;
    if (!routes) return undefined;
    for (const r of routes) {
      if (r.key === key) return r.state as StackState | undefined;
      const hit = walk(r.state);
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(root);
}

/**
 * Builds the `screenListeners` of a role's `<Tabs>`. A tab's nested stack state is NOT kept on the tab navigator's own state
 * (verified in a real run: `route.state` is undefined), so it is read from the root navigation state (`getRootState`).
 */
export function makeTabStackHygiene(getRootState: () => unknown, rootDispatch?: (a: unknown) => void) {
  return ({ navigation, route }: { navigation: TabNavLike; route: { key: string } }) => ({
    blur: () => {
      try {
        const nested =
          findRouteState(getRootState(), route.key) ??
          (navigation.getState().routes.find((r) => r.key === route.key)?.state as StackState | undefined);
        const plan = planStackCleanup(nested);
        if (!plan || !nested) return;
        // A COMPLETE state (stale: false) on purpose: a partial one is re-hydrated by React Navigation, which re-applies the tab's
        // own `screen/params` (the from=home of the push that opened it) and the Back arrow would come straight back.
        const stamp = Date.now().toString(36);
        const routes = plan.map((r, i) => ({ key: r.key ?? `${r.name}-h${stamp}${i}`, name: r.name, params: r.params }));
        (rootDispatch ?? navigation.dispatch)({
          type: 'RESET',
          payload: { ...nested, stale: false, index: routes.length - 1, routes },
          target: nested.key,
        });
      } catch {
        // cleanup is best effort; never break tab switching
      }
    },
  });
}

/** First real path segment = the tab the user is on ("/team/worker/x" → "team"). Groups like "(ceo)" are skipped. */
export function tabOfPath(pathname: string | null | undefined, chatsBase: string): string | undefined {
  const seg = (pathname ?? '').split('/').filter((s) => s && !s.startsWith('('))[0];
  const chatsTab = chatsBase.split('/').filter(Boolean).pop();
  return seg && seg !== chatsTab ? seg : undefined;
}

