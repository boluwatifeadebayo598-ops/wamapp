/**
 * Shared "a list failed to load" plumbing.
 *
 * Library loaders used to swallow query errors and return an empty list, so a dropped connection looked
 * like "you have no requests". Now:
 *   - internal `*Live` fetchers `throw new LoadFailure(rawMessage)` on a failed query,
 *   - the screen-facing `load*` functions catch it and return `{ ..., error: friendlyLoadError(...) }`,
 *   - screens show <LoadErrorState> (message + Retry) instead of the empty state when `error` is set.
 */
export class LoadFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoadFailure';
  }
}

const NETWORK_RE =
  /network request failed|failed to fetch|fetch failed|network error|networkerror|timed? ?out|timeout|offline|internet|econn|enotfound|unreachable|load failed|aborted/i;

export function isNetworkError(raw: unknown): boolean {
  const msg = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : '';
  return NETWORK_RE.test(msg);
}

/** Message safe to show to a person (no SQL / stack text). */
export function friendlyLoadError(raw: unknown): string {
  const msg = raw instanceof Error ? raw.message : typeof raw === 'string' ? raw : '';
  if (isNetworkError(raw)) {
    return 'Can’t reach the server. Check your internet connection and try again.';
  }
  if (/jwt|not authenticated|not signed in|session/i.test(msg)) {
    return 'Your session has expired. Sign in again, then retry.';
  }
  if (/permission denied|row-level security|not allowed/i.test(msg)) {
    return 'You don’t have access to this list. If that looks wrong, ask your HR or CEO.';
  }
  return 'Something went wrong while loading. Please try again.';
}

/** Run a loader that may throw LoadFailure (or any network exception) and turn that into a friendly string. */
export async function guardLoad<T>(
  run: () => Promise<T>,
  onFail: (error: string) => T,
): Promise<T> {
  try {
    return await run();
  } catch (e) {
    console.warn('load failed', e instanceof Error ? e.message : e);
    return onFail(friendlyLoadError(e));
  }
}

/** A sentence a worker can act on instead of a raw network error. */
export function friendlyAttendanceError(raw: string | null | undefined, action: 'check in' | 'check out'): string {
  if (isNetworkError(raw ?? '')) {
    return `No internet connection, so your ${action} was NOT saved. Move to a place with signal and tap it again.`;
  }
  return raw || 'Could not save attendance.';
}
