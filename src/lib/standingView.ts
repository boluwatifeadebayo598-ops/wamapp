import type { ManagerStandingReport } from './standing';

/** Pure helpers for the one-screen Standing view (unit-tested in scripts/test-ui-rules.mjs). */
export type StandingTile = { id: string; label: string; value: string; sub: string; tone: 'ok' | 'warn' | 'bad' | 'neutral' };

const num = (s: string): number | null => {
  const n = parseFloat(String(s).replace('%', ''));
  return Number.isFinite(n) ? n : null;
};

export function hasStandingData(m: ManagerStandingReport): boolean {
  if (m.building || m.badge === 'building') return false; // no rating (and no score ring) before a week of data
  const a = m.analytics;
  if (a) return !(a.presentDays === 0 && a.workingDays === 0 && a.score === 0);
  return !(m.attendanceRate === '—' || m.badge === 'none');
}

export function scoreOf(m: ManagerStandingReport): number | null {
  if (!hasStandingData(m)) return null;
  const s = m.analytics?.score ?? m.standingScore;
  return Number.isFinite(s) ? Math.max(0, Math.min(100, Math.round(s))) : null;
}

export function scoreTone(score: number | null): 'ok' | 'warn' | 'bad' | 'neutral' {
  if (score == null) return 'neutral';
  if (score >= 80) return 'ok';
  if (score >= 60) return 'warn';
  return 'bad';
}

function rateTone(v: string, good = 90, ok = 75): StandingTile['tone'] {
  const n = num(v);
  if (n == null) return 'neutral';
  return n >= good ? 'ok' : n >= ok ? 'warn' : 'bad';
}

/** Six tiles: attendance, punctuality, late arrivals, tickets, requests, duties. Everything else lives in the PDF. */
export function standingTiles(m: ManagerStandingReport): StandingTile[] {
  const a = m.analytics;
  const data = hasStandingData(m);
  const dash = '–';
  const present = a ? a.presentDays : m.presentDays;
  const absent = a ? a.absentDays : m.absentDays;
  return [
    {
      id: 'attendance',
      label: 'Attendance',
      value: data ? m.attendanceRate : dash,
      sub: data ? `${present} present · ${absent} absent` : 'No data yet',
      tone: data ? rateTone(m.attendanceRate) : 'neutral',
    },
    {
      id: 'punctuality',
      label: 'Punctuality',
      value: data ? m.onTimeRate : dash,
      sub: data ? 'on-time check-ins' : 'No data yet',
      tone: data ? rateTone(m.onTimeRate) : 'neutral',
    },
    {
      id: 'late',
      label: 'Late arrivals',
      value: data ? String(m.latenessEvents) : dash,
      sub: data ? (m.latenessEvents === 1 ? '1 late day' : `${m.latenessEvents} late days`) : 'No data yet',
      tone: !data ? 'neutral' : m.latenessEvents === 0 ? 'ok' : m.latenessEvents <= 3 ? 'warn' : 'bad',
    },
    {
      id: 'tickets',
      label: 'Tickets',
      value: data ? String(m.ticketsOpen) : dash,
      sub: data ? (a ? `open · ${a.tickets.received} received` : 'open') : 'No data yet',
      tone: !data ? 'neutral' : m.ticketsOpen === 0 ? 'ok' : m.ticketsOpen <= 2 ? 'warn' : 'bad',
    },
    {
      id: 'requests',
      label: 'Requests',
      value: data ? String(m.requests) : dash,
      sub: data ? (a ? `${a.requests.approved} approved · ${a.requests.pending} pending` : 'made') : 'No data yet',
      tone: 'neutral',
    },
    {
      id: 'duties',
      label: 'Duties',
      value: data ? m.dutiesDone : dash,
      sub: data ? 'done / assigned' : 'No data yet',
      tone: 'neutral',
    },
  ];
}

export const STANDING_PERIODS = [
  { value: '1W', label: '1W' },
  { value: '1M', label: '1M' },
  { value: '2M', label: '2M' },
  { value: '3M', label: '3M' },
  { value: '6M', label: '6M' },
  { value: '12M', label: '12M' },
] as const;

export const STANDING_PERIOD_TITLE: Record<string, string> = {
  '1W': 'Last 7 days',
  '1M': 'Last 30 days',
  '2M': 'Last 2 months',
  '3M': 'Last 3 months',
  '6M': 'Last 6 months',
  '12M': 'Last 12 months',
};
