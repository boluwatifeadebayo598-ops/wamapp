/**
 * Who may approve / reject requests (mirrors RLS policy requests_update_decider, SQL 035/053):
 * HR/Admin and the CEO. Branch / State / Regional / National managers and HODs are view-only.
 * Pure so scripts/test-ui-rules.mjs can check it.
 */
export type AppRole = 'ceo' | 'hr' | 'hod' | 'branch' | 'state' | 'regional' | 'national' | 'worker';

export function canDecideRequests(role: string | null | undefined): boolean {
  return role === 'hr' || role === 'ceo';
}

/** Tickets are issued / resolved by HR/Admin only (the CEO sees tickets but does not issue or resolve them). */
export function canIssueOrResolveTickets(role: string | null | undefined): boolean {
  return role === 'hr';
}

/** No one decides their own request, whatever their role. */
export function canDecideThisRequest(role: string | null | undefined, requesterId: string, myId: string | null): boolean {
  return canDecideRequests(role) && !!myId && requesterId !== myId;
}
