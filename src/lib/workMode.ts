/**
 * Work mode (profiles.work_mode / invites.work_mode, supabase/migrations/029 + 045):
 *   onsite — must be inside the branch geofence to check in
 *   remote — works away from the branch; the geofence is not enforced
 *   hybrid — splits time between the branch and elsewhere; the geofence is not enforced, so they can check in at the
 *            branch or remotely (their location is still recorded). Same server rule as remote (035).
 */
export type WorkMode = 'onsite' | 'remote' | 'hybrid';

export const WORK_MODES: { value: WorkMode; label: string; hint: string }[] = [
  { value: 'onsite', label: 'On-site', hint: 'Checks in at the branch (geofenced)' },
  { value: 'remote', label: 'Remote', hint: 'Works away from the branch' },
  { value: 'hybrid', label: 'Hybrid', hint: 'Branch some days, remote others' },
];

export function normalizeWorkMode(raw: unknown): WorkMode {
  const v = String(raw ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (v === 'remote' || v === 'remoteonly') return 'remote';
  if (v === 'hybrid') return 'hybrid';
  return 'onsite';
}

/** Accepts CSV / free-text values ("Remote", "hybrid", "on-site", "Onsite") — returns null if it is not recognisable. */
export function parseWorkMode(raw: unknown): WorkMode | null {
  const v = String(raw ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (!v) return null;
  if (v === 'onsite' || v === 'office' || v === 'inoffice') return 'onsite';
  if (v === 'remote' || v === 'remoteonly' || v === 'wfh') return 'remote';
  if (v === 'hybrid') return 'hybrid';
  return null;
}

export function workModeLabel(m: unknown): string {
  const v = normalizeWorkMode(m);
  return v === 'remote' ? 'Remote' : v === 'hybrid' ? 'Hybrid' : 'On-site';
}

/** Chip tone used across lists. */
export function workModeTone(m: unknown): 'onsite' | 'remote' {
  return normalizeWorkMode(m) === 'onsite' ? 'onsite' : 'remote';
}

/** Anyone who is not strictly on-site works partly/fully away from the branch. */
export function isAwayFromBranch(m: unknown): boolean {
  return normalizeWorkMode(m) !== 'onsite';
}
