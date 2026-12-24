import { Alert } from 'react-native';
import type { ManagerNote, ManagerStandingReport, StandingAnalytics } from './standing';
import { standingLabel } from '../data/mock';
import { getOrgTimeZone, offsetLabel, orgStamp } from './orgTime';

export type StandingExportPerson = {
  name: string;
  initials?: string;
  dept?: string;
  branch?: string;
  mode?: string;
  standingBadge?: string;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const PERIOD_LABEL: Record<string, string> = {
  '1W': 'Last 7 days',
  '1M': 'Last 1 month',
  '2M': 'Last 2 months',
  '3M': 'Last 3 months',
  '6M': 'Last 6 months',
  '12M': 'Last 12 months',
};

const pct = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(n)}%`);
const e = (v: unknown) => escapeHtml(String(v ?? '—'));

function tile(value: unknown, label: string): string {
  return `<td class="tile"><div class="tv">${e(value)}</div><div class="tk">${e(label)}</div></td>`;
}

/** Rows of 4 tiles in a table (tables print reliably everywhere). */
function tiles(items: [unknown, string][]): string {
  const rows: string[] = [];
  for (let i = 0; i < items.length; i += 4) {
    const slice = items.slice(i, i + 4);
    while (slice.length < 4) slice.push(['', '']);
    rows.push(`<tr>${slice.map(([v, l]) => (l ? tile(v, l) : '<td></td>')).join('')}</tr>`);
  }
  return `<table class="tiles">${rows.join('')}</table>`;
}

function bar(label: string, value: number | null, max = 100, text?: string, color = '#0F6B5C'): string {
  const w = value == null || max <= 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="bar"><div class="bh"><span>${e(label)}</span><b>${e(text ?? pct(value))}</b></div><div class="bt"><div class="bf" style="width:${w}%;background:${color}"></div></div></div>`;
}

function lines(rows: [string, unknown][]): string {
  return `<table class="lines">${rows
    .map(([k, v]) => `<tr><td class="lk">${e(k)}</td><td class="lv">${e(v)}</td></tr>`)
    .join('')}</table>`;
}

function section(title: string, body: string): string {
  return `<div class="sec"><h2>${e(title)}</h2>${body}</div>`;
}

function trendChart(a: StandingAnalytics): string {
  const pts = a.trend.filter((p) => p.present + p.absent > 0 || p.onTimeRate != null);
  if (pts.length === 0) return '<p class="muted">No check-ins to chart in this period.</p>';
  const cells = pts
    .map((p) => {
      const h = Math.max(3, Math.round(((p.onTimeRate ?? 0) / 100) * 100));
      const color = p.onTimeRate == null ? '#e5e7eb' : '#0F6B5C';
      return `<td class="cc"><div class="cv">${p.onTimeRate == null ? '' : Math.round(p.onTimeRate)}</div><div class="ct"><div class="cf" style="height:${h}px;background:${color}"></div></div><div class="ck">${e(p.label)}</div></td>`;
    })
    .join('');
  return `<table class="chart"><tr>${cells}</tr></table><p class="muted">On-time share of check-ins per ${a.unit} (%).</p>`;
}

function analyticsHtml(a: StandingAnalytics): string {
  const noActivity = a.presentDays === 0 && a.workingDays === 0;
  const resolved = a.tickets.resolvedReceived + a.tickets.resolvedRaised;
  const parts: string[] = [];
  if (noActivity) {
    parts.push(
      '<p class="note">No check-ins were recorded in this period, so attendance figures are shown as “—”. This report fills in automatically from app activity.</p>',
    );
  }
  parts.push(
    section(
      'Attendance',
      tiles([
        [pct(a.attendanceRate), 'Attendance rate'],
        [pct(a.onTimeRate), 'On-time rate'],
        [`${a.presentDays} / ${a.workingDays}`, 'Days present'],
        [a.lateDays, 'Late days'],
        [a.absentDays, 'Absent days'],
        [a.earlyOutDays, 'Early-outs'],
        [a.avgCheckIn, 'Avg clock-in'],
        [a.avgCheckOut, 'Avg clock-out'],
      ]) +
        bar('Attendance rate', a.attendanceRate) +
        bar('On-time rate', a.onTimeRate, 100, undefined, '#C4A35A') +
        '<p class="note">Absent days also include working days with no clock-out (clocked in, never clocked out) and a clock-out without a clock-in.</p>',
    ),
  );
  parts.push(section(`Punctuality trend (by ${a.unit})`, trendChart(a)));
  parts.push(
    section(
      'Time worked',
      lines([
        ['Total hours', a.totalHours],
        ['Average per day', a.avgHoursPerDay],
        ['Overtime', a.overtimeHours],
        ['Remote days', a.remoteDays],
        ['Leave days', a.leaveDays],
        ['Current on-time streak', `${a.onTimeStreakCurrent} day${a.onTimeStreakCurrent === 1 ? '' : 's'}`],
        ['Best on-time streak', `${a.onTimeStreakBest} day${a.onTimeStreakBest === 1 ? '' : 's'}`],
      ]),
    ),
  );
  parts.push(
    section(
      'Tickets',
      lines([
        ['Received (issued to them)', a.tickets.received],
        ['Raised by them', a.tickets.raised],
        ['Complaints filed', a.tickets.complaintsFiled],
        ['Resolved', resolved],
        ['Open now', a.tickets.openNow],
        ['Contested', a.tickets.contested],
        ['Avg response time', a.tickets.responseHoursAvg == null ? '—' : `${a.tickets.responseHoursAvg} h`],
      ]),
    ),
  );
  const made = Math.max(1, a.requests.made);
  parts.push(
    section(
      'Requests',
      bar('Approved', a.requests.approved, made, String(a.requests.approved)) +
        bar('Rejected', a.requests.rejected, made, String(a.requests.rejected), '#DC2626') +
        bar('Pending', a.requests.pending, made, String(a.requests.pending), '#C4A35A') +
        `<p class="muted">${a.requests.made} request${a.requests.made === 1 ? '' : 's'} made in this period.</p>`,
    ),
  );
  parts.push(
    section(
      'Work and recognition',
      lines([
        ['Duties done / assigned', a.dutiesAssigned ? `${a.dutiesDone} / ${a.dutiesAssigned}` : '—'],
        ['Commendations', a.commendations],
      ]),
    ),
  );
  parts.push(
    section(
      'How the score is made',
      (a.scoreParts.base != null ? `<p>Base score from attendance, absences, punctuality, lateness, early check-outs, consistency, location and duties: <b>${Math.round(a.scoreParts.base)}</b> / 100</p>` : '') +
        (a.scoreParts.adjustments ?? [])
          .map((x) => `<p>${e(x.label)}${x.count ? ` (${x.count})` : ''}: <b>${x.points > 0 ? '+' : ''}${x.points}</b></p>`)
          .join('') +
        '<p class="muted">Request counts, leave and remote days, average clock-in and average hours are shown for information and are not scored.</p>',
    ),
  );
  return parts.join('');
}

export function buildStandingHtml(
  person: StandingExportPerson,
  report: ManagerStandingReport,
  watermark: string,
  note?: ManagerNote | null,
): string {
  const a = report.analytics;
  const building = report.building ?? null;
  const emptyReport = a
    ? a.presentDays === 0 && a.workingDays === 0 && a.score === 0
    : report.attendanceRate === '—' || report.badge === 'none';
  const badge = building
    ? `Building · ${building.text}`
    : emptyReport
    ? 'Building'
    : person.standingBadge
      ? standingLabel(person.standingBadge as Parameters<typeof standingLabel>[0])
      : standingLabel(report.badge);
  const periodLabel = PERIOD_LABEL[report.period] ?? report.period;
  const ticketsBlock = (report.ticketList ?? []).length
    ? section(
        `Tickets received (${report.ticketsReceived ?? report.ticketList?.length ?? 0})`,
        `<ul>${(report.ticketList ?? []).map((t) => `<li>${e(t.title)} — ${e(t.outcome || t.status)}</li>`).join('')}</ul><p class="muted">Withdrawn and dismissed tickets are not counted.</p>`,
      )
    : '';
  const range = a && a.from ? `${a.from} → ${a.to}` : '';

  const summaryTiles = tiles([
    [building || emptyReport ? '—' : report.standingScore, 'Standing score'],
    [a?.grade ?? '—', 'Grade'],
    [report.attendanceRate, 'Attendance'],
    [report.onTimeRate, 'On-time'],
  ]);

  // Without the analytics function (older database / demo) fall back to the base figures so the PDF is never empty.
  const baseBlock = a
    ? ''
    : section(
        'Summary',
        lines([
          ['Present days', report.presentDays],
          ['Late days', report.lateDays],
          ['Absent days', report.absentDays],
          ['Average hours', report.avgHours],
          ['Overtime', report.overtimeHours],
          ['Leave days', report.leaveDays],
          ['Remote days', report.remoteDays],
          ['Duties done', report.dutiesDone],
          ['Open tickets', report.ticketsOpen],
          ['Requests', report.requests],
          ['Commendations', report.commendations],
        ]),
      );

  const why = (report.why ?? []).map((w) => `<li>${e(w)}</li>`).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Standing · ${escapeHtml(person.name)}</title>
  <style>
    @page { margin: 18mm 14mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 13px; }
    .head { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    .brand { font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: #0F6B5C; font-weight: 700; }
    h1 { margin: 6px 0 2px; font-size: 24px; }
    h2 { font-size: 14px; margin: 0 0 8px; color: #0f172a; }
    .sub { color: #64748b; font-size: 12px; }
    .pill { background: #0F6B5C; color: #fff; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap; }
    .sec { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; page-break-inside: avoid; }
    .tiles { width: 100%; border-collapse: separate; border-spacing: 6px; margin: -6px; margin-bottom: 4px; }
    .tile { background: #f7f6f3; border-radius: 8px; padding: 8px 10px; width: 25%; vertical-align: top; }
    .tv { font-size: 17px; font-weight: 700; color: #0F6B5C; }
    .tk { font-size: 10px; color: #64748b; margin-top: 2px; }
    .bar { margin: 8px 0; }
    .bh { display: block; font-size: 12px; margin-bottom: 3px; }
    .bh b { float: right; }
    .bt { height: 8px; background: #e5e7eb; border-radius: 4px; overflow: hidden; clear: both; }
    .bf { height: 8px; border-radius: 4px; }
    .lines { width: 100%; border-collapse: collapse; }
    .lk { padding: 6px 0; color: #64748b; border-bottom: 1px solid #f1f5f9; }
    .lv { padding: 6px 0; text-align: right; font-weight: 600; border-bottom: 1px solid #f1f5f9; }
    .chart { width: 100%; border-collapse: separate; border-spacing: 4px 0; table-layout: fixed; }
    .cc { text-align: center; vertical-align: bottom; }
    .cv { font-size: 9px; color: #64748b; height: 12px; }
    .ct { height: 100px; background: #f7f6f3; border-radius: 4px; position: relative; }
    .cf { position: absolute; bottom: 0; left: 0; right: 0; border-radius: 4px; }
    .ck { font-size: 8px; color: #64748b; margin-top: 3px; overflow: hidden; white-space: nowrap; }
    .muted { color: #94a3b8; font-size: 10px; margin: 6px 0 0; }
    .note { background: #fef3c7; color: #92400e; padding: 8px 10px; border-radius: 8px; font-size: 12px; margin-bottom: 12px; }
    ul { padding-left: 18px; color: #334155; margin: 0; }
    li { margin: 4px 0; }
    .foot { margin-top: 18px; font-size: 10px; color: #94a3b8; text-align: center; }
  </style>
</head>
<body>
  <table class="head"><tr>
    <td>
      <div class="brand">Wamapp Standing</div>
      <h1>${escapeHtml(person.name)}</h1>
      <div class="sub">${escapeHtml([person.dept, person.branch, person.mode].filter(Boolean).join(' · ') || '—')}</div>
      <div class="sub">${escapeHtml(periodLabel)}${range ? ` · ${escapeHtml(range)}` : ''} · Joined ${e(report.joined)}</div>
    </td>
    <td style="text-align:right;vertical-align:top"><span class="pill">${escapeHtml(badge)}</span></td>
  </tr></table>
  <div class="sec">${summaryTiles}</div>
  ${building ? `<div class="sec"><p class="note">Building your standing — ${e(building.text)}. A rating appears after 5 working days of attendance (or 7 days with at least 3 working days).</p></div>` : a ? analyticsHtml(a) : baseBlock}
  ${ticketsBlock}
  ${why ? `<div class="sec"><h2>Why this standing</h2><ul>${why}</ul></div>` : ''}
  ${note?.text ? `<div class="sec"><h2>Manager note</h2><p style="margin:0 0 6px;line-height:1.5">${e(note.text)}</p><p class="muted">${e(note.name)} · ${e(note.at)}</p></div>` : ''}
  <p class="foot">${escapeHtml(watermark)} · Generated ${escapeHtml(`${orgStamp()} (${getOrgTimeZone()}, ${offsetLabel()})`)}</p>
</body>
</html>`;
}

/** Print / share standing PDF via expo-print + expo-sharing. */
export async function exportStandingPdf(opts: {
  person: StandingExportPerson;
  report: ManagerStandingReport;
  watermark?: string;
  note?: ManagerNote | null;
}): Promise<{ ok: boolean; error?: string }> {
  const watermark =
    opts.watermark ?? 'Watermarked · Standing export';
  const html = buildStandingHtml(opts.person, opts.report, watermark, opts.note);

  try {
    const Print = await import('expo-print');
    const Sharing = await import('expo-sharing');

    const { uri } = await Print.printToFileAsync({ html, base64: false });
    if (!uri) {
      Alert.alert('Could not export PDF', 'The PDF could not be generated. Try again.');
      return { ok: false, error: 'Could not generate PDF' };
    }

    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Standing · ${opts.person.name}`,
        UTI: 'com.adobe.pdf',
      });
      return { ok: true };
    }

    // Fallback: system print dialog
    await Print.printAsync({ html });
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Export failed';
    Alert.alert('Could not export PDF', message);
    return { ok: false, error: message };
  }
}
