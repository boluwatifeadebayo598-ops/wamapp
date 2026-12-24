import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StandingAnalytics } from '../lib/standing';
import { colors, font, radius, shadow } from '../theme/tokens';

const pct = (n: number | null) => (n == null ? '—' : `${Math.round(n)}%`);

function Stat({ value, label, tone }: { value: string | number; label: string; tone?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statV, tone ? { color: tone } : null]}>{value}</Text>
      <Text style={styles.statK}>{label}</Text>
    </View>
  );
}

function Bar({ label, value, max = 100, text, tone = colors.teal }: { label: string; value: number | null; max?: number; text?: string; tone?: string }) {
  const w = value == null || max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <View style={{ marginBottom: 10 }}>
      <View style={styles.barHead}>
        <Text style={styles.k}>{label}</Text>
        <Text style={styles.v}>{text ?? pct(value)}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${w * 100}%`, backgroundColor: tone }]} />
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <Text style={styles.section}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </>
  );
}

function Line({ k, v, last }: { k: string; v: string | number; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.border]}>
      <Text style={styles.k}>{k}</Text>
      <Text style={styles.v}>{v}</Text>
    </View>
  );
}

/**
 * Standing analytics, all computed on the server from real app activity (supabase/migrations/046).
 * Used by the worker's own Standing screen and the manager / HR / leadership screens.
 */
export function StandingAnalyticsView({ analytics, live }: { analytics?: StandingAnalytics | null; live: boolean }) {
  if (!live) return null;
  if (!analytics) {
    return (
      <Text style={styles.empty}>
        Detailed analytics are not available yet. They turn on once the standing analytics update has been applied to the database.
      </Text>
    );
  }
  const a = analytics;
  const noActivity = a.presentDays === 0 && a.workingDays === 0;
  const unitWord = a.unit === 'month' ? 'month' : 'week';
  const trend = a.trend.filter((p) => p.present + p.absent > 0 || p.onTimeRate != null);
  const maxTrend = 100;
  const resolvedTotal = a.tickets.resolvedReceived + a.tickets.resolvedRaised;

  return (
    <View>
      {noActivity ? (
        <Text style={styles.empty}>
          No check-ins in this period yet, so attendance numbers show as “—”. Everything here fills in automatically from app activity.
        </Text>
      ) : null}

      <Section title="Overall score">
        <View style={styles.scoreRow}>
          <View style={styles.scoreCircle}>
            <Text style={styles.scoreNum}>{noActivity && a.score === 0 ? '—' : a.score}</Text>
            <Text style={styles.scoreOf}>/ 100</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Bar label="Attendance points (max 60)" value={a.scoreParts.attendancePoints} max={60} text={String(a.scoreParts.attendancePoints)} />
            <Bar label="On-time points (max 40)" value={a.scoreParts.onTimePoints} max={40} text={String(a.scoreParts.onTimePoints)} />
            <Text style={styles.small}>
              Ticket penalty −{a.scoreParts.ticketPenalty} · Commendation bonus +{a.scoreParts.commendationBonus}
            </Text>
          </View>
        </View>
      </Section>

      <Section title="Attendance">
        <View style={styles.grid}>
          <Stat value={pct(a.attendanceRate)} label="Attendance rate" />
          <Stat value={pct(a.onTimeRate)} label="On-time rate" />
          <Stat value={`${a.presentDays} / ${a.workingDays}`} label="Days present" />
          <Stat value={a.lateDays} label="Late days" tone={a.lateDays ? colors.warning : undefined} />
          <Stat value={a.absentDays} label="Absent days" tone={a.absentDays ? colors.danger : undefined} />
          <Stat value={a.earlyOutDays} label="Early-outs" tone={a.earlyOutDays ? colors.warning : undefined} />
          <Stat value={a.avgCheckIn} label="Avg clock-in" />
          <Stat value={a.avgCheckOut} label="Avg clock-out" />
        </View>
        <Bar label="Attendance rate" value={a.attendanceRate} />
        <Bar label="On-time rate" value={a.onTimeRate} tone={colors.gold} />
        <Text style={styles.small}>
          Absent days also include working days with no clock-out (clocked in, never clocked out) and a clock-out without a clock-in.
        </Text>
      </Section>

      <Section title={`Punctuality trend (by ${unitWord})`}>
        {trend.length === 0 ? (
          <Text style={styles.small}>No check-ins to chart yet.</Text>
        ) : (
          <>
            <View style={styles.chart}>
              {trend.map((p) => (
                <View key={p.start} style={styles.col}>
                  <Text style={styles.colV}>{p.onTimeRate == null ? '' : Math.round(p.onTimeRate)}</Text>
                  <View style={styles.colTrack}>
                    <View
                      style={[
                        styles.colFill,
                        { height: `${Math.max(3, ((p.onTimeRate ?? 0) / maxTrend) * 100)}%` },
                        p.onTimeRate == null && { backgroundColor: colors.line },
                      ]}
                    />
                  </View>
                  <Text style={styles.colK} numberOfLines={1}>{p.label}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.small}>Share of check-ins that were on time, per {unitWord} (%).</Text>
          </>
        )}
      </Section>

      <Section title="Time worked">
        <Line k="Total hours" v={a.totalHours} />
        <Line k="Average per day" v={a.avgHoursPerDay} />
        <Line k="Overtime" v={a.overtimeHours} />
        <Line k="Remote days" v={a.remoteDays} />
        <Line k="Leave days" v={a.leaveDays} last />
      </Section>

      <Section title="Streaks">
        <Line k="Current on-time streak" v={`${a.onTimeStreakCurrent} day${a.onTimeStreakCurrent === 1 ? '' : 's'}`} />
        <Line k="Best on-time streak" v={`${a.onTimeStreakBest} day${a.onTimeStreakBest === 1 ? '' : 's'}`} last />
      </Section>

      <Section title="Tickets">
        <Line k="Received (issued to them)" v={a.tickets.received} />
        <Line k="Raised by them" v={a.tickets.raised} />
        <Line k="Complaints filed" v={a.tickets.complaintsFiled} />
        <Line k="Resolved" v={resolvedTotal} />
        <Line k="Open now" v={a.tickets.openNow} />
        <Line k="Contested" v={a.tickets.contested} />
        <Line
          k="Avg response time"
          v={a.tickets.responseHoursAvg == null ? '—' : `${a.tickets.responseHoursAvg} h`}
          last
        />
        <Text style={styles.small}>
          Response time = time from a ticket being issued to their first acknowledge or contest
          {a.tickets.responseSamples ? ` (${a.tickets.responseSamples} ticket${a.tickets.responseSamples === 1 ? '' : 's'})` : ''}.
        </Text>
      </Section>

      <Section title="Requests">
        <Bar label="Approved" value={a.requests.approved} max={Math.max(1, a.requests.made)} text={String(a.requests.approved)} tone={colors.teal} />
        <Bar label="Rejected" value={a.requests.rejected} max={Math.max(1, a.requests.made)} text={String(a.requests.rejected)} tone={colors.danger} />
        <Bar label="Pending" value={a.requests.pending} max={Math.max(1, a.requests.made)} text={String(a.requests.pending)} tone={colors.gold} />
        <Text style={styles.small}>{a.requests.made} request{a.requests.made === 1 ? '' : 's'} made in this period.</Text>
      </Section>

      <Section title="Work and recognition">
        <Line k="Duties done / assigned" v={a.dutiesAssigned ? `${a.dutiesDone} / ${a.dutiesAssigned}` : '—'} />
        <Line k="Commendations" v={a.commendations} last />
      </Section>

      <Text style={styles.small}>
        Period {a.from} → {a.to}. Calculated automatically from check-ins, tickets, requests, duties and commendations.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8, marginTop: 4 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 14,
    ...shadow.card,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  stat: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    padding: 10,
  },
  statV: { fontFamily: font.bold, fontSize: 18, color: colors.teal },
  statK: { fontFamily: font.medium, fontSize: 11, color: colors.muted, marginTop: 2 },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  k: { fontFamily: font.regular, fontSize: 13, color: colors.muted },
  v: { fontFamily: font.semibold, fontSize: 13, color: colors.ink },
  small: { fontFamily: font.regular, fontSize: 11, color: colors.muted, marginTop: 6, lineHeight: 16 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginBottom: 12, lineHeight: 19 },
  scoreRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  scoreCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 5,
    borderColor: colors.teal,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreNum: { fontFamily: font.bold, fontSize: 24, color: colors.teal },
  scoreOf: { fontFamily: font.regular, fontSize: 10, color: colors.muted },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 130 },
  col: { flex: 1, alignItems: 'center', height: '100%' },
  colV: { fontFamily: font.semibold, fontSize: 10, color: colors.muted, height: 14 },
  colTrack: { flex: 1, width: '70%', justifyContent: 'flex-end', backgroundColor: colors.bg, borderRadius: 4, overflow: 'hidden' },
  colFill: { width: '100%', backgroundColor: colors.teal, borderRadius: 4 },
  colK: { fontFamily: font.regular, fontSize: 9, color: colors.muted, marginTop: 4, width: '100%', textAlign: 'center' },
});
