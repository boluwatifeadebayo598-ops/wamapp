/** SWR cache keys for every tab list / home bundle (kept in a tiny module so lookups don't pull in the loaders). */
export const TAB_KEYS = {
  requestsWorker: 'req.worker',
  requestsOrg: 'req.org',
  ticketsWorker: 'tix.worker',
  ticketsOrg: 'tix.org',
  chats: 'chats',
  schedule: 'schedule.summary',
  peopleHr: 'people.hr',
  team: (role: string) => `team.${role}`,
  homeDash: (role: string) => `home.dash.${role}`,
  homeMe: 'home.me',
  notifications: 'notifications.list',
  /** Last 30 days of attendance for everyone the signed-in person may see: Today / 7 / 30 / pick-dates are cut from this client-side. */
  attendanceWindow: 'att.window30',
  orgInfo: 'org.info',
  /** CEO Location settings: branch coordinates list. */
  locations: 'org.locations',
  /** Chats > General members (everyone in the company). */
  generalMembers: 'chat.general',
  /** The company's IANA time zone (SQL 063), so dates paint in company time on the first frame. */
  orgTz: 'org.tz',
  orgTerms: 'org.terms',
  standing: (workerId: string, period: string) => `standing.${workerId}.${period}`,
} as const;

export const TEAM_ROLES = ['hod', 'branch', 'state', 'regional', 'national', 'ceo'] as const;

/**
 * Cache key of a team directory. Regional managers keep one entry per branch chip (`all` by default, what their Team
 * tab uses); everyone else has ONE entry per role, plus one per branch when a branch drill-down is opened.
 */
export function teamDirKey(role: string, branchFilter?: string | null): string {
  const f = branchFilter && branchFilter !== 'all' ? branchFilter : null;
  if (role === 'regional') return `${TAB_KEYS.team('regional')}.${f ?? 'all'}`;
  return f ? `${TAB_KEYS.team(role)}.b.${f}` : TAB_KEYS.team(role);
}
