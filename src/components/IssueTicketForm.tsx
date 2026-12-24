import React, { useMemo, useState, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { TextField } from './TextField';
import { createTicket, loadIssueWorkers, type OrgWorkerOption } from '../lib/tickets';
import { colors, font, radius, shadow } from '../theme/tokens';
import { LoadErrorState } from './LoadErrorState';
import { useLoadError } from '../hooks/useLoadError';

const CATS = [
  'Conduct',
  'Duty negligence',
  'Attendance',
  'Policy',
  'Safety',
  'Facilities',
  'Security',
  'Payroll',
  'IT',
] as const;
const SEV = ['low', 'medium', 'high'] as const;

type Props = {
  presetWorkerId?: string;
  lockWorker?: boolean;
  onBack: () => void;
  onIssued: (ticketId: string) => void;
};

export function IssueTicketForm({ presetWorkerId, lockWorker, onBack, onIssued }: Props) {
  const [people, setPeople] = useState<OrgWorkerOption[]>([]);
  const [live, setLive] = useState(false);
  const [workerId, setWorkerId] = useState(presetWorkerId || '');
  const [workerQuery, setWorkerQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState<(typeof SEV)[number]>('medium');
  const [saving, setSaving] = useState(false);

  const { error: loadError, setError: setLoadError, tick, retry } = useLoadError();

  useFocusEffect(useCallback(() => {
    let active = true;
    void loadIssueWorkers().then(({ people: next, live: isLive, error }) => {
      if (!active) return;
      setLoadError(error ?? null);
      setPeople(next);
      setLive(isLive);
      if (presetWorkerId && !workerId) setWorkerId(presetWorkerId);
    });
    return () => {
      active = false;
    };
  }, [presetWorkerId, tick]));

  const worker = useMemo(() => people.find((w) => w.id === workerId), [people, workerId]);
  const locked = !!(lockWorker && worker);

  const filteredPeople = useMemo(() => {
    const q = workerQuery.trim().toLowerCase();
    if (!q) return people.slice(0, 8);
    return people.filter(
      (w) => w.name.toLowerCase().includes(q) || w.role.toLowerCase().includes(q)
    );
  }, [people, workerQuery]);

  const resolvedCategory = category.trim().replace(/\s+/g, ' ');

  const canSubmit =
    !!worker &&
    !!title.trim() &&
    !!summary.trim() &&
    resolvedCategory.length >= 2;

  const submit = () => {
    if (!canSubmit || !worker || saving) return;
    void (async () => {
      setSaving(true);
      try {
        const res = await createTicket({
          workerId: worker.id,
          workerName: worker.name,
          workerRole: worker.role,
          title: title.trim(),
          summary: summary.trim(),
          category: resolvedCategory.charAt(0).toUpperCase() + resolvedCategory.slice(1),
          severity,
        });
        if (!res.ok || !res.id) {
          Alert.alert('Could not issue ticket', res.error ?? 'Try again.');
          return;
        }
        onIssued(res.id);
      } finally {
        setSaving(false);
      }
    })();
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Issue ticket" onBack={onBack} />
      <Text style={styles.h}>Issue ticket</Text>
      <Text style={styles.p}>Worker will Ack or Contest</Text>

      <Text style={styles.section}>Concerned worker</Text>
      <LoadErrorState error={loadError} onRetry={retry} title="People couldn’t load" />
      {locked ? (
        <View style={styles.lockedWorker}>
          <Avatar initials={worker!.initials} userId={worker!.id} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={styles.lockedName}>{worker!.name}</Text>
            <Text style={styles.lockedMeta}>
              {worker!.role} · {worker!.branch}
            </Text>
          </View>
          <Text style={styles.lockedBadge}>Selected</Text>
        </View>
      ) : (
        <View style={styles.typeahead}>
          <TextInput
            style={styles.typeaheadInput}
            placeholder="Type a name to search…"
            placeholderTextColor={colors.muted}
            value={worker ? worker.name : workerQuery}
            onChangeText={(t) => {
              setWorkerQuery(t);
              setWorkerId('');
              setPickerOpen(true);
            }}
            onFocus={() => setPickerOpen(true)}
          />
          {worker && !pickerOpen ? (
            <Pressable
              style={styles.clearBtn}
              onPress={() => {
                setWorkerId('');
                setWorkerQuery('');
                setPickerOpen(true);
              }}
            >
              <Text style={styles.clearText}>Change</Text>
            </Pressable>
          ) : null}
          {pickerOpen && !worker ? (
            <View style={styles.dropdown}>
              {filteredPeople.length === 0 ? (
                <Text style={styles.emptyDrop}>No matches</Text>
              ) : (
                filteredPeople.map((w) => (
                  <Pressable
                    key={w.id}
                    style={styles.dropRow}
                    onPress={() => {
                      setWorkerId(w.id);
                      setWorkerQuery(w.name);
                      setPickerOpen(false);
                    }}
                  >
                    <Avatar initials={w.initials} userId={w.id} size={32} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.dropName}>{w.name}</Text>
                      <Text style={styles.dropMeta}>{w.role}</Text>
                    </View>
                  </Pressable>
                ))
              )}
            </View>
          ) : null}
        </View>
      )}

      <TextField
        label="Title"
        value={title}
        onChangeText={setTitle}
        placeholder="Short concern title"
        style={{ marginBottom: 12, marginTop: 4 }}
      />
      <TextField
        label="Details / message"
        value={summary}
        onChangeText={setSummary}
        placeholder="What happened and why it matters…"
        multiline
        style={{ minHeight: 100, textAlignVertical: 'top', marginBottom: 12 }}
      />

      <TextField
        label="Category"
        value={category}
        onChangeText={(t) => setCategory(t.slice(0, 60))}
        placeholder="Type any category, e.g. Uniform policy"
        hint="Tap a suggestion or write your own."
        style={{ marginBottom: 8 }}
      />
      <View style={styles.chips}>
        {CATS.map((c) => (
          <Pressable key={c} onPress={() => setCategory(c)} style={[styles.chip, resolvedCategory.toLowerCase() === c.toLowerCase() && styles.chipOn]}>
            <Text style={[styles.chipText, resolvedCategory.toLowerCase() === c.toLowerCase() && styles.chipTextOn]}>{c}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.section}>Severity</Text>
      <View style={styles.chips}>
        {SEV.map((s) => (
          <Pressable key={s} onPress={() => setSeverity(s)} style={[styles.chip, severity === s && styles.chipOn]}>
            <Text style={[styles.chipText, severity === s && styles.chipTextOn]}>
              {s[0].toUpperCase() + s.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      <Button label="Issue ticket" disabled={!canSubmit || saving} loading={saving} onPress={submit} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  chipText: { fontFamily: font.medium, fontSize: 12, color: colors.ink },
  chipTextOn: { color: '#fff' },
  branchNote: {
    backgroundColor: colors.soft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 16,
  },
  branchNoteText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  lockedWorker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.teal,
    padding: 12,
    marginBottom: 14,
    ...shadow.card,
  },
  lockedName: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  lockedMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  lockedBadge: {
    fontFamily: font.semibold,
    fontSize: 11,
    color: colors.teal,
    backgroundColor: colors.soft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  typeahead: { marginBottom: 14, position: 'relative', zIndex: 2 },
  typeaheadInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.ink,
  },
  clearBtn: { position: 'absolute', right: 12, top: 12 },
  clearText: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  dropdown: {
    marginTop: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    ...shadow.card,
  },
  dropRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  dropName: { fontFamily: font.semibold, fontSize: 14, color: colors.ink },
  dropMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  emptyDrop: {
    padding: 14,
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
  },
});
