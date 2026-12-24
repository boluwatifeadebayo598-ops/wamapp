import { roleTitle } from './orgTermsStore';
import { getOnboardingData } from '../utils/storage';
import { getMyProfile, hasLiveSession, type Profile } from './session';
import { supabase } from './supabase';

export type DisplayMe = {
  live: boolean;
  name: string;
  initials: string;
  /** Job title / display title (e.g. Dispatch rider) */
  title: string;
  /** App role label matching profiles.role (e.g. Worker, HR) */
  roleLabel: string;
  org: string;
  email: string;
  phone: string;
  deptName: string | null;
  branchName: string | null;
  orgId: string | null;
  profile: Profile | null;
  /** profiles.avatar_url (storage path) or null when no picture. */
  avatarUrl: string | null;
};

function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatRoleLabel(role: string | null | undefined): string {
  const r = (role || '').trim().toLowerCase();
  if (!r) return 'Member';
  const own = roleTitle(r); // the organisation's own word ("Senior Pastor", "Teacher" ...)
  if (own) return own;
  return r.charAt(0).toUpperCase() + r.slice(1);
}

/** Looks like an email local-part used as a placeholder name (e.g. jane.doe). */
function looksLikeEmailLocalPart(name: string, email: string | null | undefined): boolean {
  const n = name.trim().toLowerCase();
  if (!n || !email) return false;
  const local = email.split('@')[0]?.trim().toLowerCase() || '';
  if (!local) return false;
  return n === local || n === local.replace(/[._]/g, ' ');
}

type OnboardingSnap = {
  fullName?: string;
  companyName?: string;
  founderRole?: string;
  email?: string;
};

/**
 * Resolve the signed-in user's display identity.
 * With a live Supabase session, never fall back to the demo CEO (Adaobi),
 * and never prefer leftover founder onboarding data over the live profile
 * (invitees on a shared device previously showed Founder/CEO).
 */
export async function loadDisplayMe(demoFallback: {
  name: string;
  initials: string;
  title: string;
  org: string;
  email: string;
  phone: string;
}): Promise<DisplayMe> {
  const live = await hasLiveSession();
  if (!live) {
    return {
      live: false,
      ...demoFallback,
      roleLabel: 'Member',
      deptName: null,
      branchName: null,
      orgId: null,
      profile: null,
      avatarUrl: null,
    };
  }

  const profile = await getMyProfile();
  const onboard = (await getOnboardingData<OnboardingSnap>()) ?? {};
  const role = (profile?.role || '').trim().toLowerCase();
  const isCeo = role === 'ceo';

  let orgName: string | null = null;
  let deptName: string | null = null;
  let branchName: string | null = null;
  if (profile?.org_id) {
    const [{ data: org }, deptRes, branchRes] = await Promise.all([
      supabase.from('organizations').select('name').eq('id', profile.org_id).maybeSingle(),
      profile.dept_id
        ? supabase
            .from('departments')
            .select('name')
            .eq('id', profile.dept_id)
            .eq('org_id', profile.org_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      profile.branch_id
        ? supabase
            .from('branches')
            .select('name')
            .eq('id', profile.branch_id)
            .eq('org_id', profile.org_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    orgName = (org?.name as string | null)?.trim() || null;
    deptName = (deptRes.data?.name as string | null)?.trim() || null;
    branchName = (branchRes.data?.name as string | null)?.trim() || null;
  }

  const profileName = profile?.full_name?.trim() || '';
  const email = profile?.email?.trim() || onboard.email?.trim() || '';
  // Prefer real invite/profile name; skip email-local-part placeholders leftover from signup.
  const name =
    (profileName && !looksLikeEmailLocalPart(profileName, email) ? profileName : '') ||
    onboard.fullName?.trim() ||
    profileName ||
    email.split('@')[0] ||
    'You';

  const org =
    orgName ||
    (isCeo ? onboard.companyName?.trim() : '') ||
    (profile?.org_id ? 'Your organisation' : 'Finish setup to create your org');

  const jobTitle = profile?.job_title?.trim() || '';
  // Founder onboarding title only for CEO — never overwrite worker/HR invite roles.
  const founderTitle = isCeo ? onboard.founderRole?.trim() || '' : '';
  const title =
    jobTitle ||
    founderTitle ||
    (isCeo ? roleTitle('ceo') ?? 'CEO' : formatRoleLabel(role || 'Member'));

  const roleLabel = formatRoleLabel(role || 'Member');
  const initials = profile?.initials?.trim() || initialsFrom(name);

  return {
    live: true,
    name,
    initials,
    title,
    roleLabel,
    org,
    email,
    phone: '',
    deptName,
    branchName,
    orgId: profile?.org_id ?? null,
    profile,
    avatarUrl: profile?.avatar_url?.trim() || null,
  };
}

/** Initial DisplayMe for screens before loadDisplayMe resolves. */
export function demoDisplayMe(demoFallback: {
  name: string;
  initials: string;
  title: string;
  org: string;
  email: string;
  phone: string;
}): DisplayMe {
  return {
    live: false,
    ...demoFallback,
    roleLabel: 'Member',
    deptName: null,
    branchName: null,
    orgId: null,
    profile: null,
    avatarUrl: null,
  };
}

/** Neutral placeholder before loadDisplayMe — avoids Acme name/geo flash on live. */
export function blankDisplayMe(): DisplayMe {
  return {
    live: false,
    name: '',
    initials: '?',
    title: '',
    roleLabel: 'Member',
    org: '',
    email: '',
    phone: '',
    deptName: null,
    branchName: null,
    orgId: null,
    profile: null,
    avatarUrl: null,
  };
}
