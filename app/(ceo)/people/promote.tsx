import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, CatalogSelect, CATALOG_CUSTOM, DropdownField, Screen, TextField, ScreenHeader } from '../../../src/components';
import { getOrgPerson, promotePerson } from '../../../src/lib/people';
import { deptsForBranch } from '../../../src/lib/orgCatalogStore';
import { useOrgCatalog } from '../../../src/hooks/useOrgCatalog';
import { ensureOrgRole } from '../../../src/lib/orgCatalog';
import { colors, font } from '../../../src/theme/tokens';

export default function Promote() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const router = useRouter();
  const id = String(workerId ?? '');
  const [name, setName] = useState('…');
  const [currentTitle, setCurrentTitle] = useState('');
  const [role, setRole] = useState('');
  const [roleSelect, setRoleSelect] = useState('');
  const [makeHod, setMakeHod] = useState(false);
  const [personRole, setPersonRole] = useState('');
  // shared, always-fresh org lists (cached, refetched on focus / after every create / realtime)
  const catalog = useOrgCatalog(['roles', 'depts']);
  const titles = catalog.titles;
  const [personBranch, setPersonBranch] = useState<string | null>(null);
  const deps = useMemo(() => deptsForBranch(catalog.depts, personBranch), [catalog.depts, personBranch]);
  const [hodDeptId, setHodDeptId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getOrgPerson(id).then(({ person }) => {
      if (cancelled || !person) return;
      setName(person.name);
      setCurrentTitle(person.jobTitle);
      setRole(person.jobTitle);
      setRoleSelect(person.jobTitle || '');
      setPersonRole(person.role);
      setPersonBranch(person.branchId ?? null);
      if (person.role === 'hod') setMakeHod(true);
      if (person.deptId) setHodDeptId(person.deptId);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const isCustom = roleSelect === CATALOG_CUSTOM;
  const finalTitle = (isCustom ? role : roleSelect || role).trim();
  const titleOptions = useMemo(() => {
    const list = [...titles];
    // keep the person's current title selectable even if it is not in the org catalog
    if (currentTitle && !list.some((t) => t.toLowerCase() === currentTitle.toLowerCase())) {
      list.unshift(currentTitle);
    }
    return list.map((t) => ({ label: t, value: t }));
  }, [titles, currentTitle]);

  const confirm = async () => {
    if (!finalTitle || busy) return;
    if (makeHod && !hodDeptId) {
      Alert.alert('Department required', 'Choose the department this HOD will head.');
      return;
    }
    setBusy(true);
    if (isCustom) {
      const saved = await ensureOrgRole(finalTitle);
      if (!saved.ok) {
        setBusy(false);
        Alert.alert('Could not save job role', saved.error ?? 'Try again.');
        return;
      }
    }
    const res = await promotePerson({
      personId: id,
      jobTitle: finalTitle,
      ...(makeHod && personRole !== 'ceo' && personRole !== 'hr'
        ? { appRole: 'hod', deptId: hodDeptId }
        : {}),
    });
    setBusy(false);
    if (!res.ok) {
      Alert.alert('Could not promote', res.error ?? 'Try again.');
      return;
    }
    if (res.usedLive) {
      Alert.alert('Promoted', `${name} → ${finalTitle}`);
    } else {
      Alert.alert('Demo only', 'Sign in to apply this change in your organisation.');
    }
    router.dismissTo('/(ceo)/people');
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader title="Promote" />
      <Text style={styles.h}>Promote</Text>
      <Text style={styles.p}>
        {name} · current: {currentTitle || '—'}
      </Text>
      <CatalogSelect
        label="New job title"
        options={titleOptions}
        value={roleSelect}
        onChange={(v) => {
          setRoleSelect(v);
          if (v !== CATALOG_CUSTOM) setRole(v);
          else setRole('');
        }}
        customText={role}
        onCustomText={setRole}
        customLabel="Custom job title"
        customPlaceholder="Type the job title"
        emptyNote="No roles yet - create one"
        placeholder="Select job title"
      />
      {personRole === 'ceo' || personRole === 'hr' ? null : (
        <>
          <Pressable
            onPress={() => setMakeHod((v) => !v)}
            style={styles.toggle}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: makeHod }}
          >
            <View style={[styles.box, makeHod && styles.boxOn]}>
              {makeHod ? <Text style={styles.tick}>✓</Text> : null}
            </View>
            <Text style={styles.toggleText}>Make head of department (HOD access)</Text>
          </Pressable>
          {makeHod ? (
            <DropdownField
              label="Department they will head"
              hint="Required. Replaces the current HOD of that department, if any."
              value={hodDeptId}
              options={deps.map((d) => ({ label: d.name, value: d.id }))}
              onChange={setHodDeptId}
              placeholder={deps.length ? 'Select department' : 'No departments yet - create one'}
              sheetNote={deps.length ? undefined : 'No departments yet - create one'}
            />
          ) : null}
        </>
      )}
      <TextField
        label="Note to HOD"
        value={note}
        onChangeText={setNote}
        placeholder="Optional context…"
        multiline
        style={{ minHeight: 80, textAlignVertical: 'top', marginBottom: 16 }}
      />
      <Button
        label={busy ? 'Saving…' : 'Confirm promotion'}
        disabled={!finalTitle || busy || (makeHod && !hodDeptId)}
        onPress={confirm}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  boxOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  tick: { color: '#fff', fontSize: 13, fontFamily: font.bold },
  toggleText: { fontFamily: font.medium, fontSize: 14, color: colors.ink, flex: 1 },
  h: { fontFamily: font.bold, fontSize: 24, color: colors.ink, letterSpacing: -0.4 },
  p: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 16,
  },
});
