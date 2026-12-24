import { setIssueFromHome } from '../../../src/utils/hrNav';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Chip, Icon, Screen, ScreenHeader, SegmentedControl } from '../../../src/components';
import { isFromHome } from '../../../src/utils/navOrigin';
import { type ComplaintItem, type TicketItem } from '../../../src/data/mock';
import { loadHrTicketList } from '../../../src/lib/tickets';
import { blankDisplayMe, loadDisplayMe, type DisplayMe } from '../../../src/lib/me';
import { colors, font, radius, shadow } from '../../../src/theme/tokens';
import { LoadErrorState } from '../../../src/components/LoadErrorState';
import { useSwrFocus } from '../../../src/hooks/useSwrFocus';
import { TAB_KEYS } from '../../../src/lib/tabData';
import { ListSkeleton } from '../../../src/components/ListSkeleton';
import { useLoadError } from '../../../src/hooks/useLoadError';
import { useSeenOnFocus } from '../../../src/lib/tabBadges';

const ALL_CATS = 'All categories';

function severityTone(s: string) {
  if (s === 'high') return 'danger' as const;
  if (s === 'medium') return 'warning' as const;
  return 'neutral' as const;
}

function ticketStatusLabel(s: string) {
  if (s === 'acknowledged') return 'Awaiting worker';
  if (s === 'contested') return 'Contested';
  if (s === 'resolved') return 'Resolved';
  return 'Awaiting worker';
}

export default function HrTicketsIndex() {
  useSeenOnFocus(['ticket']);
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromHome = isFromHome(from);
  const [seg, setSeg] = useState<'tickets' | 'complaints'>('tickets');
  const [view, setView] = useState<'open' | 'progress' | 'closed'>('open');
  const [compView, setCompView] = useState<'inbox' | 'responded'>('inbox');
  const [cat, setCat] = useState<string>(ALL_CATS);
  const [picker, setPicker] = useState(false);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [live, setLive] = useState(false);
  // Categories are free text: list what exists on the tickets (custom ones included).
  const categoryOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of tickets) {
      const c = (t.category ?? '').trim();
      if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
    }
    return [ALL_CATS, ...[...seen.values()].sort((x, y) => x.localeCompare(y))];
  }, [tickets]);
  const [me, setMe] = useState<DisplayMe>(blankDisplayMe());

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();
  const { loading } = useSwrFocus({
    key: TAB_KEYS.ticketsOrg,
    load: () => loadHrTicketList(),
    tick,
    onData: (list) => {
      setLoadError(list.error ?? null);
      setTickets(list.tickets);
      setComplaints(list.complaints);
      setLive(list.live);
    },
    onSoftError: (r) => setLoadError(r.error ?? null),
  });
  useEffect(() => {
    let active = true;
    void loadDisplayMe({ name: 'HR', initials: 'HR', title: 'HR', org: '', email: '', phone: '' }).then((display) => {
      if (active) setMe(display);
    });
    return () => {
      active = false;
    };
  }, []);

  /** Live: branch name from profile/branches. Never Ikeja mock copy. */
  const branchLabel = live
    ? (me.branchName?.trim() || '—')
    : '—';

  const openCount = tickets.filter((t) => t.status === 'open' || t.status === 'contested').length;
  const newComplaints = complaints.filter((c) => c.status === 'open').length;

  const ticketList = useMemo(() => {
    const openish = (s: string) => s === 'open' || s === 'contested';
    const progress = (s: string) => s === 'acknowledged';
    let rows = [...tickets];
    if (view === 'open') rows = rows.filter((t) => openish(t.status));
    else if (view === 'progress') rows = rows.filter((t) => progress(t.status));
    else rows = rows.filter((t) => t.status === 'resolved' || t.status === 'acknowledged');
    if (cat !== ALL_CATS) rows = rows.filter((t) => (t.category ?? '').toLowerCase() === cat.toLowerCase());
    return rows;
  }, [view, cat, tickets]);

  const complaintList = useMemo(() => {
    return complaints.filter((c) =>
      compView === 'inbox' ? c.status === 'open' : c.status === 'responded'
    );
  }, [compView, complaints]);

  return (
    <Screen scroll tabFriendly>
      {fromHome ? <ScreenHeader title="" homeHref="/(hr)/home" href="/(hr)/home" replace /> : null}
      {seg === 'tickets' ? (
        <View style={styles.titleRow}>
          <Text style={styles.h}>Tickets</Text>
          <Pressable style={styles.issueBtn} onPress={() => { setIssueFromHome(false); router.push('/(hr)/tickets/issue'); }}>
            <Icon name="plus" size={16} color="#fff" />
            <Text style={styles.issueText}>Issue</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.titleRow}>
          <Text style={styles.h}>Complaints</Text>
          <View style={styles.badgeGold}>
            <Text style={styles.badgeGoldText}>{newComplaints} new</Text>
          </View>
        </View>
      )}
      <View style={styles.branchPill}>
        <Text style={styles.branchPillText}>{live ? `${branchLabel.toUpperCase()} · LIVE` : "ORG · —"}</Text>
      </View>
      <Text style={styles.hint}>
        {seg === 'tickets'
          ? 'You issue · Resolve · Uphold / Dismiss contested'
          : 'Worker → HR · respond from inbox'}
        {live ? ' · Live' : ' · Demo'}
      </Text>

      <SegmentedControl
        style={{ marginBottom: 12 }}
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'tickets', label: 'Tickets' },
          { value: 'complaints', label: 'Complaints' },
        ]}
      />

      {loading ? (
        <ListSkeleton />
      ) : seg === 'tickets' ? (
        <View style={{ gap: 10 }}>
          <SegmentedControl
            value={view}
            onChange={setView}
            options={[
              { value: 'open', label: `Open · ${openCount}` },
              { value: 'progress', label: 'In progress' },
              { value: 'closed', label: 'Closed' },
            ]}
          />

          <View style={styles.fixedBranch}>
            <Icon name="building" size={16} color={colors.teal} />
            <Text style={styles.fixedBranchText}>{branchLabel}</Text>
          </View>

          <Pressable
            style={styles.dropdown}
            onPress={() => setPicker(true)}
            accessibilityRole="button"
            accessibilityLabel="Filter by category"
          >
            <View style={styles.dropdownLeft}>
              <Icon name="filter" size={16} color={colors.teal} />
              <Text style={styles.dropdownLabel}>{cat}</Text>
            </View>
            <Icon name="chevron" size={16} color={colors.muted} style={{ transform: [{ rotate: '90deg' }] }} />
          </Pressable>

          {ticketList.map((t) => (
            <Pressable
              key={t.id}
              style={styles.card}
              onPress={() => router.push(`/(hr)/tickets/${t.id}`)}
            >
              <View style={styles.cardTop}>
                <Chip
                  label={t.severity[0].toUpperCase() + t.severity.slice(1)}
                  tone={severityTone(t.severity)}
                />
                <Text style={styles.age}>
                  {t.code ?? `#${t.id.replace('t', '')}`} · {t.age ?? t.openedAt}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{t.title}</Text>
              <Text style={styles.cardMeta}>
                {(t.branchCode ?? t.location ?? branchLabel)} · {t.category} · {t.workerName}
              </Text>
              <View style={styles.cardTags}>
                <Chip label={t.category} tone="teal" />
                <Chip
                  label={ticketStatusLabel(t.status)}
                  tone={t.status === 'contested' ? 'warning' : 'success'}
                />
              </View>
            </Pressable>
          ))}
          <LoadErrorState error={loadError} onRetry={retry} title="Tickets couldn’t load" />
          {!loadError && ticketList.length === 0 ? (
            <Text style={styles.empty}>No tickets in this view.</Text>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <SegmentedControl
            value={compView}
            onChange={setCompView}
            options={[
              { value: 'inbox', label: 'Inbox' },
              { value: 'responded', label: 'Responded' },
            ]}
          />
          {complaintList.map((c) => (
            <Pressable
              key={c.id}
              style={styles.card}
              onPress={() => router.push(`/(hr)/tickets/complaint/${c.id}`)}
            >
              <View style={styles.cardTop}>
                <Chip
                  label={c.statusLabel ?? (c.status === 'open' ? 'New' : 'Responded')}
                  tone={c.status === 'open' ? 'pending' : 'success'}
                />
                <Text style={styles.age}>
                  {c.code ?? c.id} · {c.age ?? c.submittedAt}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{c.title}</Text>
              <Text style={styles.cardMeta}>
                {c.fromName} · {c.branchLabel ?? branchLabel}
              </Text>
              <View style={styles.cardTags}>
                <Chip label={c.category ?? 'General'} tone="teal" />
                <Chip
                  label={
                    c.directedTo === 'ceo'
                      ? 'Directed to CEO'
                      : c.directedTo === 'hr'
                        ? 'Directed to HR'
                        : c.directedTo === 'bm'
                          ? 'To Manager'
                          : c.directedTo === 'hod'
                            ? 'To HOD'
                            : 'To CEO + HR'
                  }
                  tone="teal"
                />
              </View>
            </Pressable>
          ))}
          {!loadError && complaintList.length === 0 ? (
            <Text style={styles.empty}>No complaints in this view.</Text>
          ) : null}
        </View>
      )}

      <Modal visible={picker} transparent animationType="fade" onRequestClose={() => setPicker(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setPicker(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Category</Text>
            {categoryOptions.map((opt) => {
              const on = cat === opt;
              return (
                <Pressable
                  key={opt}
                  style={[styles.sheetRow, on && styles.sheetRowOn]}
                  onPress={() => {
                    setCat(opt);
                    setPicker(false);
                  }}
                >
                  <Text style={[styles.sheetRowText, on && styles.sheetRowTextOn]}>{opt}</Text>
                  {on ? <Icon name="check" size={18} color={colors.teal} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  h: { fontFamily: font.bold, fontSize: 28, color: colors.ink, letterSpacing: -0.5 },
  issueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.teal,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  issueText: { fontFamily: font.semibold, fontSize: 13, color: '#fff' },
  badgeGold: {
    backgroundColor: colors.softGold,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  badgeGoldText: { fontFamily: font.semibold, fontSize: 12, color: colors.warning },
  branchPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.soft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    marginTop: 8,
  },
  branchPillText: {
    fontFamily: font.semibold,
    fontSize: 10,
    color: colors.teal,
    letterSpacing: 0.6,
  },
  hint: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 8, marginBottom: 4 },
  fixedBranch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  fixedBranchText: { fontFamily: font.semibold, fontSize: 14, color: colors.teal },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...shadow.card,
  },
  dropdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  dropdownLabel: { fontFamily: font.semibold, fontSize: 14, color: colors.ink, flexShrink: 1 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow.card,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  age: { fontFamily: font.regular, fontSize: 11, color: colors.muted },
  cardTitle: { fontFamily: font.bold, fontSize: 15, color: colors.ink, marginTop: 10 },
  cardMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 4 },
  cardTags: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, paddingVertical: 16 },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,28,30,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 4,
  },
  sheetTitle: {
    fontFamily: font.bold,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  sheetRowOn: { backgroundColor: colors.soft },
  sheetRowText: { fontFamily: font.medium, fontSize: 15, color: colors.ink },
  sheetRowTextOn: { fontFamily: font.semibold, color: colors.teal },
});
