/**
 * Tiny dev-only timing log. Every cached list / detail screen reports:
 *   [perf] <label> first-paint cached 3ms      (memory or device cache painted)
 *   [perf] <label> first-paint live 840ms      (nothing cached: waited for the network)
 *   [perf] <label> network 612ms               (the background refresh)
 * Only active in development builds (__DEV__); in release builds every call is a no-op.
 * The last 200 lines are kept in memory (getPerfLog) so a QA build can print them.
 */
type PerfLine = { at: number; label: string; kind: string; ms: number };
const lines: PerfLine[] = [];

declare const __DEV__: boolean | undefined;
const enabled = typeof __DEV__ !== 'undefined' ? __DEV__ : false;

export function perfNow(): number {
  return Date.now();
}

export function perfLog(label: string, kind: string, startedAt: number): number {
  const ms = Date.now() - startedAt;
  if (!enabled) return ms;
  lines.push({ at: Date.now(), label, kind, ms });
  if (lines.length > 200) lines.shift();
  console.log(`[perf] ${label} ${kind} ${ms}ms`);
  return ms;
}

export function getPerfLog(): PerfLine[] {
  return lines.slice();
}
