/**
 * Role words and the invite chain (mirrors supabase/migrations/049 `invites_before_insert`; the database is the real gate).
 *
 *   database role  ->  shown as
 *   ceo            ->  CEO
 *   hr             ->  HR/Admin   (Branch HR/Admin = hr with a branch; HR and Admin are the SAME role)
 *   national       ->  Manager         (oversight, whole organisation)
 *   branch         ->  Branch Manager  (oversight, one branch)
 *   hod / worker   ->  HOD / Worker
 *
 * Who may invite whom:
 *   CEO            anyone (Manager always; Branch Manager only when the organisation has 2+ branches)
 *   Manager        HR/Admin, HOD, Worker
 *   Branch Manager HR/Admin, HOD, Worker   (own branch)
 *   HR/Admin       HOD, Worker             (own branch)
 * Managers and Branch Managers never issue / resolve tickets or approve requests / locations.
 */
import { roleTitle } from './orgTermsStore';

export type InviterRole = 'ceo' | 'national' | 'branch' | 'hr';

/** Roles with a decision power (tickets, requests, locations). Managers only recommend to HR/Admin. */
export const DECIDER_ROLES = ['hr', 'ceo'] as const;

export function canDecide(role: string | null | undefined): boolean {
  return role === 'hr' || role === 'ceo';
}

export function canInvite(role: string | null | undefined): role is InviterRole {
  return role === 'ceo' || role === 'hr' || role === 'branch' || role === 'national';
}

/** Dropdown labels offered in the invite form's app-role list. */
export function inviteRoleOptions(inviter: InviterRole, multiBranch: boolean, opts?: { offerCeo?: boolean }): string[] {
  const out: string[] = ['Worker', 'HOD'];
  // SQL 085: the Admin who set the organisation up may invite its CEO (once, while it has none).
  if (inviter === 'hr' && opts?.offerCeo) out.push('CEO');
  if (inviter !== 'hr') out.push('HR/Admin');
  if (inviter === 'ceo') {
    out.push('Manager'); // always offered
    if (multiBranch) out.push('Branch Manager'); // only when the organisation chose multiple branches
    out.push('Custom');
  }
  return out;
}

/** Display word for a database role value. */
export function roleWord(role: string | null | undefined): string {
  const own = roleTitle(role); // the organisation's own word ("Senior Pastor") when it has one
  if (own) return own;
  switch ((role || '').trim().toLowerCase()) {
    case 'ceo':
      return 'CEO';
    case 'hr':
      return 'HR/Admin';
    case 'national':
      return 'Manager';
    case 'branch':
      return 'Branch Manager';
    case 'state':
      return 'State manager';
    case 'regional':
      return 'Regional manager';
    case 'hod':
      return 'HOD';
    case 'worker':
      return 'Worker';
    default: {
      const r = (role || '').trim();
      return r ? r.charAt(0).toUpperCase() + r.slice(1) : 'Member';
    }
  }
}

/** Invite-form label (or typed custom text) -> database role value. */
export function mapUiRoleToEnum(role: string): string {
  const r = role.trim().toLowerCase().replace(/\s+/g, ' ');
  if (['admin', 'hr / admin', 'hr/admin', 'hr-admin', 'hr'].includes(r)) return 'hr';
  if (r === 'manager') return 'national';
  if (r === 'branch manager') return 'branch';
  if (r === 'custom') return 'worker';
  if (['ceo', 'hod', 'worker', 'branch', 'state', 'regional', 'national'].includes(r)) return r;
  return 'worker';
}

/** What the invite form's role list shows for one of its (English) option values: the organisation's own title. */
export function roleOptionLabel(uiRole: string): string {
  if (uiRole === 'Custom') return uiRole;
  return roleTitle(mapUiRoleToEnum(uiRole)) ?? uiRole;
}
