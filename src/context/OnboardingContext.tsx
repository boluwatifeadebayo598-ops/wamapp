import React, { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import {
  clearOnboardingDraft,
  getOnboardingDraft,
  saveOnboardingData,
  saveOnboardingDraft,
  setHasCompletedOnboarding,
  setOrgPrefs,
} from '../utils/storage';
import { supabaseConfigured } from '../lib/supabase';
import { hasLiveSession } from '../lib/session';
import type { OrgMode } from '../data/mock';
import { persistOnboardingToSupabase } from '../lib/onboarding';

export type OnboardingState = {
  email: string;
  fullName: string;
  password: string;
  /** Chosen first: the country the organisation is in. */
  country: string;
  companyName: string;
  founderRole: string;
  orgType: string;
  orgTypeOther: string;
  teamSize: string;
  industry: string;
  locationsMode: 'one' | 'multiple' | '';
  branchCount: number;
  locationName: string;
  locationAddress: string;
  locationCity: string;
  locationCountry: string;
  locationLat: string;
  locationLng: string;
  locationRadius: string;
  workModel: string;
  hasShifts: boolean | null;
  workStart: string;
  workEnd: string;
  shifts: { name: string; start: string; end: string }[];
  /** Minutes after the start time before a check-in counts as Late (default 10, any 0-240). */
  graceMinutes: string;
  /** How early staff may check in before the start time (minutes). null = Anytime. Default 60 (SQL 075). */
  earlyCheckinMinutes: number | null;
  workingDays: string[];
};

const initial: OnboardingState = {
  email: '',
  fullName: '',
  password: '',
  country: '',
  companyName: '',
  founderRole: '',
  orgType: '',
  orgTypeOther: '',
  teamSize: '',
  industry: '',
  locationsMode: '',
  branchCount: 2,
  locationName: '',
  locationAddress: '',
  locationCity: '',
  locationCountry: 'Nigeria',
  locationLat: '',
  locationLng: '',
  locationRadius: '200',
  workModel: '',
  hasShifts: null,
  workStart: '09:00',
  workEnd: '17:00',
  shifts: [],
  graceMinutes: '10',
  earlyCheckinMinutes: 60,
  workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
};

type CompleteResult = {
  usedLive: boolean;
  error?: string;
  /** Account has no session yet (e.g. email confirmation pending): answers are saved, sign in to finish. */
  needsSignIn?: boolean;
  /** Setup finished but hours / shifts were not saved: tell the founder where to fix it. */
  scheduleWarning?: string;
};

type Ctx = {
  data: OnboardingState;
  update: (patch: Partial<OnboardingState>) => void;
  complete: () => Promise<CompleteResult>;
  /** Forget every answer (and the saved draft on this phone): the next question is the first one again. */
  reset: () => Promise<void>;
  totalSteps: number;
};

const OnboardingContext = createContext<Ctx | null>(null);

export const ONBOARDING_TOTAL = 15;

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<OnboardingState>(initial);
  const hydrated = useRef(false);

  // Restore an unfinished setup (same phone) so sign-in can resume exactly where they left off.
  useEffect(() => {
    let alive = true;
    void getOnboardingDraft<Partial<OnboardingState>>().then((draft) => {
      if (!alive) return;
      if (draft && typeof draft === 'object') {
        setData((d) => {
          const merged = { ...d };
          (Object.keys(draft) as (keyof OnboardingState)[]).forEach((k) => {
            const cur = d[k];
            const untouched = JSON.stringify(cur) === JSON.stringify(initial[k]);
            if (untouched && draft[k] !== undefined) (merged as Record<string, unknown>)[k] = draft[k];
          });
          return merged;
        });
      }
      hydrated.current = true;
    });
    return () => {
      alive = false;
    };
  }, []);

  // Save answers (never the password) as they are entered.
  useEffect(() => {
    if (!hydrated.current) return;
    const { password: _pw, ...persistable } = data;
    void saveOnboardingDraft(persistable).catch(() => undefined);
  }, [data]);

  const value = useMemo<Ctx>(
    () => ({
      data,
      update: (patch) => setData((d) => ({ ...d, ...patch })),
      reset: async () => {
        setData(initial);
        await clearOnboardingDraft().catch(() => undefined);
      },
      complete: async () => {
        // Never persist the password (AsyncStorage is not encrypted); it is only needed for sign-up.
        const { password: _password, ...persistable } = data;
        await saveOnboardingData(persistable);
        const orgMode: OrgMode = data.locationsMode === 'one' ? 'single' : 'multi';
        const hasRemotes =
          data.workModel === 'Remote only' || data.workModel === 'Hybrid';
        await setOrgPrefs({ orgMode, hasRemotes });

        // Backend configured but nobody is signed in (e.g. email confirmation pending): do NOT enter the
        // app (it would bounce to Sign in). Keep the saved answers; sign-in resumes and finishes setup.
        if (supabaseConfigured && !(await hasLiveSession())) {
          return { usedLive: false, needsSignIn: true };
        }

        const live = await persistOnboardingToSupabase(data);
        if (!live.ok) {
          // Not finished: stay on review so they can fix it / retry. Answers remain saved.
          return { usedLive: true, error: live.error };
        }

        await setHasCompletedOnboarding(true);
        await clearOnboardingDraft();
        return { usedLive: live.usedLive, scheduleWarning: live.scheduleError };
      },
      totalSteps: ONBOARDING_TOTAL,
    }),
    [data],
  );

  return (
    <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>
  );
}

export function useOnboarding() {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error('useOnboarding requires OnboardingProvider');
  return ctx;
}
