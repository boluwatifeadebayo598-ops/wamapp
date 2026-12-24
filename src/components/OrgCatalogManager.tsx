import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button } from './Button';
import { DropdownField } from './DropdownField';
import { Screen } from './Screen';
import { ScreenHeader } from './ScreenHeader';
import { TextField } from './TextField';
import {
  createDepartmentWithHead,
  createOrgRole,
  deleteDepartment,
  deleteOrgRole,
  getHqBranchId,
  listHodCandidates,
  listOrgDepts,
  type HodCandidate,
  listOrgRoles,
  renameOrgRole,
  updateDepartment,
} from '../lib/orgCatalog';
import { colors, font, radius } from '../theme/tokens';
import { LoadErrorState } from './LoadErrorState';
import { useOrgCatalog } from '../hooks/useOrgCatalog';

type Item = {
  id: string;
  name: string;
  hodUserId?: string | null;
  hodName?: string | null;
  hodPending?: string | null;
  branchId?: string | null;
};

const ASSIGN_LATER = '__later__';
const ASSIGN_NOW = '__now__';

type Props = {
  kind: 'role' | 'dept';
  backHref: string;
  homeHref: string;
  /** CEO: in a multi-branch company the department's branch can be chosen (default HQ). HR / Branch Manager always use their own. */
  chooseBranch?: boolean;
};

const COPY = {
  role: {
    screen: 'Create role',
    title: 'Job roles',
    intro:
      'Job titles your team uses (e.g. Cleaner, Accountant, Teacher). Add them here, then pick them when you invite people. No department needed.',
    label: 'Role name',
    placeholder: 'e.g. Cleaner',
    save: 'Save role',
    listTitle: 'Your roles',
    empty: 'No roles yet. Add your first one above.',
    singular: 'role',
  },
  dept: {
    screen: 'Create department',
    title: 'Departments',
    intro:
      'Add your departments one at a time. They appear in invite, transfer and notice pickers.',
    label: 'Department name',
    placeholder: 'e.g. Customer Success',
    save: 'Save department',
    listTitle: 'Your departments',
    empty: 'No departments yet. Add your first one above.',
    singular: 'department',
  },
} as const;

/** Shared Create role / Create department screen (CEO + HR/Admin). */
export function OrgCatalogManager({ kind, backHref, homeHref, chooseBranch = false }: Props) {
  const c = COPY[kind];
  const catalog = useOrgCatalog(['branches']);
  const branches = catalog.branches;
  const multiBranch = branches.length > 1;
  const [newBranch, setNewBranch] = useState<string>('');
  const [hqId, setHqId] = useState<string | null>(null);
  useEffect(() => {
    if (kind !== 'dept' || !chooseBranch) return;
    void getHqBranchId().then((id) => {
      setHqId(id);
      setNewBranch((cur) => cur || id || '');
    });
  }, [kind, chooseBranch]);
  const branchName = (id?: string | null) => branches.find((b) => b.id === id)?.name ?? null;
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [hod, setHod] = useState(ASSIGN_LATER);
  /** New department: 'later' | 'now' (name + email) */
  const [headMode, setHeadMode] = useState<'later' | 'now'>('later');
  const [headName, setHeadName] = useState('');
  const [headEmail, setHeadEmail] = useState('');
  const [candidates, setCandidates] = useState<HodCandidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (kind === 'role') {
      const r = await listOrgRoles();
      setItems(r.roles);
      setLive(r.live);
      setLoadError(r.error ?? null);
    } else {
      const [r, c] = await Promise.all([listOrgDepts(), listHodCandidates()]);
      setItems(
        r.depts.map((d) => ({
          id: d.id,
          name: d.name,
          hodUserId: d.hodUserId,
          hodName: d.hodName,
          hodPending: d.hodPendingName,
          branchId: d.branchId,
        })),
      );
      setLive(r.live);
      setLoadError(r.error ?? null);
      setCandidates(c.people);
    }
    setLoading(false);
  }, [kind]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const resetForm = () => {
    setName('');
    setHod(ASSIGN_LATER);
    setHeadMode('later');
    setHeadName('');
    setHeadEmail('');
    setEditingId(null);
  };

  const onSave = async () => {
    if (busy || !name.trim()) return;
    if (kind === 'dept' && !editingId && headMode === 'now') {
      if (!headName.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(headEmail.trim())) {
        Alert.alert('Head of department', 'Enter their name and a valid email, or choose Assign later.');
        return;
      }
    }
    setBusy(true);
    try {
      let res;
      if (editingId) {
        const before = items.find((i) => i.id === editingId);
        res =
          kind === 'role'
            ? await renameOrgRole(editingId, before?.name ?? '', name)
            : await updateDepartment(editingId, { name, hodUserId: hod === ASSIGN_LATER ? null : hod });
      } else {
        if (kind === 'role') {
          res = await createOrgRole(name);
        } else {
          const dres = await createDepartmentWithHead(
            name,
            headMode === 'now' ? { name: headName, email: headEmail } : null,
            chooseBranch && multiBranch ? newBranch || hqId || null : null,
          );
          res = dres;
          if (dres.ok && dres.usedLive) {
            if (dres.head === 'invited') {
              Alert.alert(
                dres.emailed ? 'Department saved · invite sent' : 'Department saved · invite not emailed',
                dres.emailed
                  ? `${headName.trim()} was invited as head of department. They are linked automatically when they finish onboarding.`
                  : `${headName.trim()} is invited, but the email could not be sent${dres.emailError ? ` (${dres.emailError})` : ''}. Re-send it from People.`,
              );
            } else if (dres.head === 'linked') {
              Alert.alert('Department saved', `${headName.trim()} is already on your team and is now the head of department.`);
            }
          }
        }
      }
      if (!res.ok) {
        Alert.alert(`Could not save ${c.singular}`, res.error ?? 'Try again.');
        return;
      }
      if (!res.usedLive) {
        Alert.alert('Demo only', `Sign in to create ${c.singular}s in your organisation.`);
        return;
      }
      resetForm();
      await load();
    } finally {
      setBusy(false);
    }
  };

  const onEdit = (item: Item) => {
    setEditingId(item.id);
    setName(item.name);
    setHod(item.hodUserId ?? ASSIGN_LATER);
  };

  const onDelete = (item: Item) => {
    Alert.alert(`Delete ${c.singular}?`, `“${item.name}” will be removed from your lists.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res =
              kind === 'role'
                ? await deleteOrgRole(item.id, item.name)
                : await deleteDepartment(item.id, item.name);
            if (!res.ok) {
              Alert.alert(`Can't delete “${item.name}”`, res.error ?? 'Try again.');
              return;
            }
            if (editingId === item.id) resetForm();
            await load();
          })();
        },
      },
    ]);
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title={c.screen} href={backHref} homeHref={homeHref} replace />
      <Text style={styles.h}>{c.title}</Text>
      <Text style={styles.p}>{c.intro}</Text>

      <TextField
        label={editingId ? `Edit ${c.singular}` : c.label}
        value={name}
        onChangeText={setName}
        placeholder={c.placeholder}
        autoCapitalize="words"
        returnKeyType={kind === 'role' ? 'done' : 'next'}
        onSubmitEditing={kind === 'role' ? () => void onSave() : undefined}
        style={{ marginBottom: 12 }}
      />
      {kind === 'dept' && !editingId && chooseBranch && multiBranch ? (
        <DropdownField
          label="Branch"
          hint="A department belongs to one branch only. Each branch's manager or HR/Admin creates that branch's own departments."
          value={newBranch || hqId || ''}
          options={branches.map((b) => ({ label: b.id === hqId ? `${b.name} (HQ)` : b.name, value: b.id }))}
          onChange={setNewBranch}
          placeholder="Choose a branch"
        />
      ) : null}
      {kind === 'dept' && editingId ? (
        <DropdownField
          label="Head of department (HOD)"
          hint="Pick from your active people (the CEO is not offered), or clear it."
          value={hod}
          options={[
            { label: 'Assign later', value: ASSIGN_LATER },
            ...candidates.map((p) => ({
              label: p.jobTitle ? `${p.name} · ${p.jobTitle}` : p.name,
              value: p.id,
            })),
          ]}
          onChange={setHod}
          placeholder="Assign later"
        />
      ) : null}
      {kind === 'dept' && !editingId ? (
        <>
          <DropdownField
            label="Head of department (HOD)"
            hint="Assign now: enter their name and email. They are invited as HOD and linked to this department when they onboard."
            value={headMode === 'now' ? ASSIGN_NOW : ASSIGN_LATER}
            options={[
              { label: 'Assign later', value: ASSIGN_LATER },
              { label: 'Assign now (name + email)', value: ASSIGN_NOW },
            ]}
            onChange={(v) => setHeadMode(v === ASSIGN_NOW ? 'now' : 'later')}
            placeholder="Assign later"
          />
          {headMode === 'now' ? (
            <>
              <TextField
                label="Head's full name"
                value={headName}
                onChangeText={setHeadName}
                autoCapitalize="words"
                style={{ marginBottom: 12 }}
              />
              <TextField
                label="Head's email"
                value={headEmail}
                onChangeText={setHeadEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                style={{ marginBottom: 12 }}
              />
            </>
          ) : null}
        </>
      ) : null}
      <Button
        label={editingId ? 'Save changes' : c.save}
        disabled={!name.trim()}
        loading={busy}
        onPress={() => void onSave()}
        style={{ marginBottom: editingId ? 8 : 20 }}
      />
      {editingId ? (
        <Button label="Cancel edit" variant="ghost" onPress={resetForm} style={{ marginBottom: 20 }} />
      ) : null}

      <Text style={styles.section}>{c.listTitle}</Text>
      {loading ? (
        <ActivityIndicator color={colors.teal} style={{ marginTop: 16 }} />
      ) : loadError ? (
        <LoadErrorState
          error={loadError}
          onRetry={() => {
            setLoadError(null);
            setLoading(true);
            void load();
          }}
          title="Couldn’t load the list"
        />
      ) : !live ? (
        <Text style={styles.empty}>Demo mode — sign in to manage your organisation's {c.singular}s.</Text>
      ) : items.length === 0 ? (
        <Text style={styles.empty}>{c.empty}</Text>
      ) : (
        <View style={styles.list}>
          {items.map((i) => (
            <View key={i.id} style={[styles.row, editingId === i.id && styles.rowOn]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{i.name}</Text>
                {kind === 'dept' ? (
                  <Text style={styles.rowMeta}>
                    {multiBranch && branchName(i.branchId) ? `${branchName(i.branchId)} · ` : ''}HOD: {i.hodName || (i.hodUserId ? 'Assigned' : i.hodPending ? `${i.hodPending} (invited)` : 'Not assigned')}
                  </Text>
                ) : null}
              </View>
              <Pressable onPress={() => onEdit(i)} hitSlop={8} accessibilityLabel={`Edit ${i.name}`}>
                <Text style={styles.edit}>Edit</Text>
              </Pressable>
              <Pressable onPress={() => onDelete(i)} hitSlop={8} accessibilityLabel={`Delete ${i.name}`}>
                <Text style={styles.del}>Delete</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 16,
    lineHeight: 19,
  },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  empty: { fontFamily: font.regular, fontSize: 13, color: colors.muted, lineHeight: 19 },
  error: { fontFamily: font.regular, fontSize: 13, color: colors.danger, lineHeight: 19 },
  list: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowOn: { backgroundColor: colors.soft },
  rowName: { fontFamily: font.semibold, fontSize: 15, color: colors.ink },
  rowMeta: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  edit: { fontFamily: font.semibold, fontSize: 13, color: colors.teal },
  del: { fontFamily: font.semibold, fontSize: 13, color: colors.danger },
});
