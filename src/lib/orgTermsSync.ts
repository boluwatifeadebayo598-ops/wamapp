/**
 * Keeps the organisation's titles (orgTermsStore.ts) in step with the database (SQL 084: organizations.terms + org_type).
 * Nothing here blocks the UI. On a database without 084 the column is missing: the titles simply stay the company words.
 */
import { supabase, supabaseConfigured } from './supabase';
import { getMyProfile, hasLiveSession } from './session';
import { TAB_KEYS } from './tabKeys';
import { swrReadPersisted, swrSet } from '../utils/swrCache';
import { DEFAULT_TERMS, cleanOverrides, founderTitleOverride, kindOfOrgType, overridesFor, type Terms } from './orgTerms';
import { getOrgTypeText, setOrgTerms } from './orgTermsStore';

type Stored = { orgType: string | null; terms: unknown };

export async function hydrateOrgTerms(): Promise<void> {
  const stored = await swrReadPersisted<Stored>(TAB_KEYS.orgTerms);
  if (stored) setOrgTerms(stored.orgType, stored.terms);
}

let inflight: Promise<boolean> | null = null;

/** Read org_type + terms from the organisation row. true = refreshed. */
export function refreshOrgTerms(): Promise<boolean> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      if (!supabaseConfigured || !(await hasLiveSession())) return false;
      const orgId = (await getMyProfile())?.org_id;
      if (!orgId) return false;
      let res = await supabase.from('organizations').select('org_type, terms').eq('id', orgId).maybeSingle();
      if (res.error) {
        // 084 not run yet (no terms column): still pick up the organisation type for its default titles.
        res = (await supabase.from('organizations').select('org_type').eq('id', orgId).maybeSingle()) as typeof res;
      }
      if (res.error || !res.data) return false;
      const row = res.data as { org_type?: string | null; terms?: unknown };
      const terms = cleanOverrides(row.terms);
      setOrgTerms(row.org_type ?? null, terms);
      swrSet<Stored>(TAB_KEYS.orgTerms, { orgType: row.org_type ?? null, terms });
      return true;
    } catch {
      return false;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export type SaveTermsResult = { ok: boolean; error?: string; needsSql?: boolean };

/**
 * CEO: save the organisation type and the titles they changed. `wanted` is the full set shown in the editor; only the
 * differences from the defaults of `orgType` are stored (so changing the type later re-defaults the untouched ones).
 */
export async function saveOrgTerms(orgType: string, wanted: Partial<Terms>): Promise<SaveTermsResult> {
  if (!supabaseConfigured || !(await hasLiveSession())) return { ok: false, error: 'Sign in to change the titles.' };
  const overrides = overridesFor(orgType, wanted);
  const { error } = await supabase.rpc('set_org_terms', { p_terms: overrides, p_org_type: orgType });
  if (error) {
    if (/set_org_terms|schema cache|could not find the function/i.test(error.message)) {
      return { ok: false, needsSql: true, error: 'Changing titles needs supabase/migrations/084_org_terms.sql. Ask an admin to run it in the Supabase SQL Editor.' };
    }
    if (/Only the CEO/i.test(error.message)) return { ok: false, error: 'Only the top leader (CEO) can change the titles.' };
    return { ok: false, error: error.message };
  }
  setOrgTerms(orgType, overrides);
  swrSet<Stored>(TAB_KEYS.orgTerms, { orgType, terms: overrides });
  return { ok: true };
}

/**
 * Right after sign-up creates the organisation: store its type (so the default titles apply) and, when the founder chose a
 * real title such as "General Overseer", make that the top-leader title.
 */
export async function applyOrgTypeToNewOrg(orgType: string, founderRole?: string | null): Promise<void> {
  try {
    if (!orgType) return;
    const ceo = founderTitleOverride(orgType, founderRole);
    if (!ceo && orgType === getOrgTypeText()) return;
    await saveOrgTerms(orgType, ceo ? { ...DEFAULT_TERMS[kindOfOrgType(orgType)], ceo } : {});
  } catch {
    /* the CEO can set it later in Settings */
  }
}
