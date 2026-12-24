import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from './Button';
import { CatalogSelect, CATALOG_CUSTOM } from './CatalogSelect';
import { DropdownField } from './DropdownField';
import { Screen } from './Screen';
import { TextField } from './TextField';
import { ScreenHeader } from './ScreenHeader';
import { WorkModePicker } from './WorkModePicker';
import type { WorkMode } from '../lib/workMode';
import { useOrg } from '../context/OrgContext';
import { departments } from '../data/mock';
import { createInvite, sendInviteEmail } from '../lib/invites';
import { listShifts, type Shift } from '../lib/companyPolicy';
import { ensureDepartment, ensureOrgRole } from '../lib/orgCatalog';
import { deptsForBranch } from '../lib/orgCatalogStore';
import { computeInviteBranchContext } from '../lib/people';
import { getMyProfile, type Profile } from '../lib/session';
import { useOrgCatalog } from '../hooks/useOrgCatalog';
import { inviteRoleOptions, roleOptionLabel, type InviterRole } from '../lib/inviteRoles';
import { roleTitle, useOrgTerms } from '../lib/orgTermsStore';
import { colors, font, radius } from '../theme/tokens';

const NO_DEPT = '__none__';

type Props = {
  /** Who is inviting (decides which app roles are offered). */
  inviter: InviterRole;
  /** Route group, e.g. '/(ceo)' */
  base: string;
  from?: string;
  /** The Admin who set the organisation up may invite its CEO while it has none: shows the CEO in the role list. */
  offerCeo?: boolean;
  /** Pre-select a role of the list (e.g. 'CEO' from the "Invite your CEO" card). */
  initialRole?: string;
};
const CUSTOM = CATALOG_CUSTOM;

export function InviteTeammateForm({ inviter, base, from, offerCeo, initialRole }: Props) {
  const router = useRouter();
  const { setHasRemotes } = useOrg();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [jobTitleSelect, setJobTitleSelect] = useState('');
  const terms = useOrgTerms(); // re-render when the organisation's titles change
  const [appRole, setAppRole] = useState<string>(initialRole === 'CEO' && offerCeo ? 'CEO' : 'Worker');
  const [customAppRole, setCustomAppRole] = useState('');
  const [deptId, setDeptId] = useState('');
  const [customDeptName, setCustomDeptName] = useState('');
  const [duties, setDuties] = useState('');
  const [mode, setMode] = useState<WorkMode>('onsite');
  const [busy, setBusy] = useState(false);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftId, setShiftId] = useState('');
  const [branchId, setBranchId] = useState<string | null>(null);
  /**
   * Roles / departments / branches come from the shared org catalog store (cached, refetched on focus, on every create /
   * rename / delete and on realtime changes), NOT from a one-off load at mount: this screen stays mounted in the stack,
   * so a one-off load kept showing "No roles yet" after the roles had been created.
   */
  const catalog = useOrgCatalog();
  useEffect(() => {
    let alive = true;
    void listShifts().then((r) => {
      if (alive) setShifts(r.rows);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [me, setMe] = useState<Profile | null | undefined>(undefined);
  const [demoDeptSeeded, setDemoDeptSeeded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getMyProfile().then((p) => {
      if (!cancelled) setMe(p);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** True once the lists (cache or live) and the inviter's profile are known. */
  const structureReady = catalog.ready && me !== undefined;
  /** Live org session — never seed Acme mock dept ids. */
  const isLiveStructure = catalog.live;
  const branchCtx = useMemo(
    () => (structureReady ? computeInviteBranchContext(catalog.branches, me ?? null, catalog.live) : null),
    [structureReady, catalog.branches, catalog.live, me],
  );
  const branchOptions = branchCtx?.branches ?? [];
  const showBranchPicker = branchCtx?.showPicker ?? false;
  const orgBranchCount = branchCtx?.orgBranchCount ?? 0;
  const orgInfo = useOrg();
  // 2+ branches according to the picker list OR the cached org info (whichever knows first): Branch Manager is offered, and
  // only then is any branch wording shown. Single-location companies never see it.
  const multiBranch = orgBranchCount > 1 || orgInfo.isMultiBranch;
  // departments belong to one branch (SQL 067): offer the chosen branch's own plus shared ones
  const orgDeps = useMemo(() => deptsForBranch(catalog.depts, branchId || null), [catalog.depts, branchId]);
  const jobTitleOptions = catalog.titles;

  // Keep the chosen branch valid when the branch list changes (default branch on first load).
  useEffect(() => {
    if (!branchCtx) return;
    setBranchId((cur) => (cur && branchCtx.branches.some((b) => b.id === cur) ? cur : branchCtx.defaultBranchId));
  }, [branchCtx]);

  // Demo sessions only: preselect the first sample department once.
  useEffect(() => {
    if (structureReady && !catalog.live && !demoDeptSeeded && catalog.depts.length === 0) {
      setDemoDeptSeeded(true);
      setDeptId(departments[0]?.id ?? '');
    }
  }, [structureReady, catalog.live, catalog.depts.length, demoDeptSeeded]);

  const deptOptions = orgDeps.length
    ? orgDeps
    : !structureReady || isLiveStructure
      ? []
      : departments.map((d) => ({ id: d.id, name: d.name }));

  const customJobTitle = jobTitleSelect === CUSTOM;
  const customDept = deptId === CUSTOM;

  const jobOptions = useMemo(
    () => jobTitleOptions.map((t) => ({ label: t, value: t })),
    [jobTitleOptions],
  );
  const deptSelectOptions = useMemo(
    () => [
      { label: 'No department (optional)', value: NO_DEPT },
      ...deptOptions.map((d) => ({ label: d.name, value: d.id })),
    ],
    [deptOptions],
  );

  // Manager is always offered where the inviter may invite one; Branch Manager only in multi-branch orgs.
  const roleDropdownOptions = useMemo(
    () =>
      inviteRoleOptions(inviter, multiBranch, { offerCeo }).map((r) => ({
        label: r === 'Custom' ? 'Custom app role…' : roleOptionLabel(r),
        value: r,
      })),
    [inviter, multiBranch, offerCeo, terms],
  );

  const branchDropdownOptions = useMemo(
    () => branchOptions.map((b) => ({ label: b.name, value: b.id })),
    [branchOptions],
  );

  const resolvedAppRole = appRole === 'Custom' ? customAppRole.trim() : appRole;
  // Inviting the organisation's CEO: no branch, department or job-title pickers; they join with the leader's title.
  const isCeo = appRole === 'CEO';
  const noDept = !deptId || deptId === NO_DEPT;
  const resolvedDept = customDept
    ? customDeptName.trim()
    : noDept
      ? ''
      : deptOptions.find((d) => d.id === deptId)?.name ?? '';
  const resolvedJobTitle = isCeo
    ? roleTitle('ceo') ?? 'CEO'
    : customJobTitle
      ? jobTitle.trim()
      : (jobTitleSelect || jobTitle).trim();
  const liveDeptId =
    customDept || noDept
      ? null
      : orgDeps.some((d) => d.id === deptId)
        ? deptId
        : isLiveStructure
          ? null
          : deptId;

  const canSend =
    structureReady &&
    !!name.trim() &&
    !!email.trim() &&
    !!resolvedJobTitle &&
    !!resolvedAppRole &&
    (appRole !== 'Custom' || !!customAppRole.trim()) &&
    (!customDept || !!customDeptName.trim()) &&
    (noDept || customDept || !!deptOptions.find((d) => d.id === deptId)) &&
    // a HOD heads a department, so it is the one role that needs one
    (appRole !== 'HOD' || !!resolvedDept) &&
    (!showBranchPicker || isCeo || !!branchId) &&
    // a Branch Manager manages one branch: it must be chosen
    (appRole !== 'Branch Manager' || !!branchId) &&
    !busy;

  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    if (mode !== 'onsite') setHasRemotes(true);

    // "Custom" job title / department → auto-save to the org catalog (live orgs only).
    let finalDeptId = liveDeptId;
    // Only CEO and HR/Admin can add to the org's role / department catalog; others use what already exists.
    const canCatalog = inviter === 'ceo' || inviter === 'hr';
    if (isLiveStructure) {
      if (customDept && !canCatalog) {
        setBusy(false);
        Alert.alert('Department not found', 'Ask HR/Admin to create that department first, or pick an existing one.');
        return;
      }
      if (customJobTitle && canCatalog) {
        const r = await ensureOrgRole(resolvedJobTitle);
        if (!r.ok) {
          setBusy(false);
          Alert.alert('Could not save job role', r.error ?? 'Try again.');
          return;
        }
      }
      if (customDept) {
        const d = await ensureDepartment(resolvedDept, branchId || undefined);
        if (!d.ok) {
          setBusy(false);
          Alert.alert('Could not save department', d.error ?? 'Try again.');
          return;
        }
        finalDeptId = d.id ?? null;
      }
    }

    if (resolvedAppRole.toLowerCase() === 'hod' && isLiveStructure && !finalDeptId) {
      setBusy(false);
      Alert.alert('Department required', 'Choose the department this HOD will head.');
      return;
    }

    const inviteRole = resolvedAppRole;
    const result = await createInvite({
      email: email.trim(),
      fullName: name.trim(),
      role: inviteRole,
      jobTitle: resolvedJobTitle,
      branchId: isCeo ? null : branchId ?? null,
      deptId: isCeo ? null : finalDeptId,
      deptName: resolvedDept,
      duties: duties.trim() || undefined,
      workMode: mode,
      shiftId: shiftId || null,
    });

    if (!result.ok) {
      setBusy(false);
      Alert.alert('Invite failed', result.error ?? 'Try again');
      return;
    }

    let emailSent = '0';
    let emailError = '';
    if (result.usedLive && result.token) {
      const mail = await sendInviteEmail({
        email: email.trim(),
        fullName: name.trim(),
        token: result.token,
        inviteId: result.id,
      });
      emailSent = mail.ok ? '1' : '0';
      emailError = mail.ok ? '' : mail.error ?? 'Email could not be sent';
    }

    setBusy(false);
    router.replace({
      pathname: `${base}/people/activation-sent` as never,
      params: {
        name: name.trim(),
        email: email.trim(),
        token: result.token ?? '',
        live: result.usedLive ? '1' : '0',
        emailSent,
        emailError,
        ...(from === 'home' ? { from: 'home' } : {}),
      },
    });
  };

  return (
    <Screen scroll tabFriendly>
      <ScreenHeader
        title="Invite teammate"
        href={(inviter === 'ceo' || inviter === 'hr' ? `${base}/people` : `${base}/team`) as never}
        homeHref={`${base}/home` as never}
        replace
      />
      <Text style={styles.h}>Invite teammate</Text>
      <Text style={styles.p}>Upload their details · they sign in with that email</Text>
      <TextField label="Full name" value={name} onChangeText={setName} style={{ marginBottom: 12 }} />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        style={{ marginBottom: 12 }}
      />

      {showBranchPicker && !isCeo ? (
        <DropdownField
          label={appRole === 'Branch Manager' ? 'Branch they will manage' : 'Branch'}
          hint={appRole === 'Branch Manager' ? 'They will see only this branch and can invite its HR/Admin and workers' : 'Where they will work — saved on the invite'}
          value={branchId ?? ''}
          options={branchDropdownOptions}
          onChange={(v) => setBranchId(v)}
          placeholder="Select branch"
        />
      ) : null}

      {!isCeo ? (
      <CatalogSelect
        label="Job title (required)"
        hint="The roles your organisation has created — or choose Custom to add a new one"
        options={jobOptions}
        value={jobTitleSelect}
        onChange={(v) => {
          setJobTitleSelect(v);
          setJobTitle(v === CUSTOM ? '' : v);
        }}
        customText={jobTitle}
        onCustomText={setJobTitle}
        customLabel="Custom job title"
        customPlaceholder="Type the job title"
        emptyNote="No roles yet - create one"
        placeholder="Select job title"
        loading={!structureReady}
      />
      ) : null}

      {!isCeo ? (
      <CatalogSelect
        label={appRole === 'HOD' ? 'Department (required for a HOD)' : 'Department (optional)'}
        hint={
          !structureReady
            ? 'Loading departments…'
            : appRole === 'HOD'
              ? 'Required for a HOD — they will become this department\'s head when they accept'
              : 'Optional. Leave empty if they do not belong to a department yet'
        }
        options={deptSelectOptions}
        value={deptId}
        onChange={(v) => {
          setDeptId(v === NO_DEPT ? '' : v);
          if (v !== CUSTOM) setCustomDeptName('');
        }}
        customText={customDeptName}
        onCustomText={setCustomDeptName}
        customLabel="Custom department"
        customPlaceholder="Type the department name"
        emptyNote="No departments yet - create one"
        placeholder="Select department"
        loading={!structureReady}
      />
      ) : null}

      {!isCeo ? (
      <TextField
        label="Duties"
        value={duties}
        onChangeText={setDuties}
        placeholder="Short description of their duties"
        style={{ marginBottom: 12 }}
      />
      ) : null}

      <DropdownField
        label="App permission role"
        hint={
          multiBranch && inviter === 'ceo'
            ? 'Controls what they can do in Wamapp — separate from job title. Managers (whole organisation) and Branch Managers (one branch) oversee only: they cannot issue tickets or approve requests.'
            : inviter === 'ceo'
              ? 'Controls what they can do in Wamapp — separate from job title. Managers oversee only: they cannot issue tickets or approve requests.'
              : 'Controls what they can do in Wamapp — separate from job title.'
        }
        value={appRole}
        options={roleDropdownOptions}
        onChange={(v) => setAppRole(v)}
        placeholder="Select app role"
      />
      {appRole === 'Custom' ? (
        <TextField
          label="Custom app role"
          value={customAppRole}
          onChangeText={setCustomAppRole}
          placeholder="e.g. Branch coordinator"
          style={{ marginBottom: 12 }}
        />
      ) : null}

      {isCeo ? (
        <View style={styles.ceoNote}>
          <Text style={styles.ceoNoteText}>
            {roleTitle('ceo') ?? 'The CEO'} gets full access: sees everyone, approves requests and tickets, and changes the organisation’s settings and titles. Only invite the real leader. You stay the admin.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.section}>Work mode</Text>
          <WorkModePicker value={mode} onChange={setMode} />
          {shifts.length > 0 ? (
            <DropdownField
              label="Shift (optional)"
              hint="If they work a shift, choose it now. They can only clock in around their shift. Leave it as company hours otherwise."
              value={shiftId}
              options={[
                { label: 'Company hours (no shift)', value: '' },
                ...shifts.map((s) => ({ label: `${s.name} (${s.start} - ${s.end})`, value: s.id })),
              ]}
              onChange={(v) => setShiftId(v)}
              placeholder="Company hours (no shift)"
            />
          ) : null}
        </>
      )}
      <Button
        label={busy ? 'Sending…' : 'Upload & send invite email'}
        disabled={!canSend}
        onPress={send}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.bold, fontSize: 22, color: colors.ink, letterSpacing: -0.4 },
  p: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16 },
  section: { marginTop: 8, fontFamily: font.semibold, fontSize: 14, color: colors.ink, marginBottom: 8 },
  ceoNote: { backgroundColor: colors.soft, borderRadius: 14, padding: 14, marginBottom: 14 },
  ceoNoteText: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.ink },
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
});
