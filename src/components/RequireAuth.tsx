import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { allowDemoLogin } from '../lib/appEnv';
import { getMyProfile, hasLiveSession, isProfileInactive } from '../lib/session';
import { ensurePushRegistered } from '../lib/push';
import { mustSetHomeLocation } from '../lib/homeLocation';
import { startChatUnread } from '../lib/chatUnread';
import { startTabBadges } from '../lib/tabBadges';
import { prefetchTabData } from '../lib/tabData';
import { IncomingCallListener } from './IncomingCallListener';
import { PushTapRouter } from './PushTapRouter';
import { PlanBanner } from './PlanBanner';
import { startBillingWatch } from '../lib/billingStatus';
import { useOrgTerms } from '../lib/orgTermsStore';
import { colors } from '../theme/tokens';
import { getSessionLoggedIn, homeForRole, setDemoRole, signOut, type DemoRole } from '../utils/storage';

/**
 * Gate role route groups. Production requires a live Supabase session.
 * Non-production also allows the local demo session flag (stand123 QA).
 */
export function RequireAuth({ children, role }: { children: React.ReactNode; role?: DemoRole }) {
  // When the organisation's titles change (first sign-in, or the CEO edited them) the screens are drawn again with the new words.
  const termsKey = Object.values(useOrgTerms()).join('|');
  const [ready, setReady] = useState(false);
  const [ok, setOk] = useState(false);
  const [redirectTo, setRedirectTo] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let stopUnread: (() => void) | null = null;
    (async () => {
      const [session, live] = await Promise.all([getSessionLoggedIn(), hasLiveSession()]);
      let allowed = live || (allowDemoLogin() && session);
      let redirect: string | null = null;
      // Paint the screen NOW (the checks below need the network). If a check fails it redirects a moment later.
      if (alive && allowed) {
        setOk(true);
        setReady(true);
      }
      if (live && role) {
        // A deep link / stale tab must never open another role's screens (data is protected by RLS either way).
        const profile = await getMyProfile();
        if (isProfileInactive(profile)) {
          await signOut();
          allowed = false;
        } else if (profile && !profile.org_id) {
          // Signed in but never finished setup (no organisation): index runs the repair / resume logic.
          redirect = '/';
        } else if (profile?.role && profile.role !== role) {
          const actual = profile.role as DemoRole;
          await setDemoRole(actual);
          redirect = homeForRole(actual);
        } else if (await mustSetHomeLocation().catch(() => false)) {
          // Remote / hybrid with no (or a rejected) home location: required step, sent to HR/Admin for approval.
          redirect = '/auth/home-location';
        }
      }
      if (alive) {
        setOk(allowed);
        setRedirectTo(redirect);
        setReady(true);
      }
      if (live && allowed && !redirect) {
        void ensurePushRegistered();
        const stopBilling = startBillingWatch();
        // Chat unread badges (realtime) and the first fill of every tab's cache, all in parallel and off the critical path.
        if (alive) {
          const stopChat = startChatUnread();
          const stopBadges = startTabBadges();
          stopUnread = () => {
            stopChat();
            stopBadges();
            stopBilling();
          };
        } else {
          stopBilling();
        }
        if (role) void prefetchTabData(role).catch(() => undefined);
      }
    })();
    return () => {
      alive = false;
      stopUnread?.();
    };
  }, []);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.bg,
        }}
      >
        <ActivityIndicator color={colors.teal} />
      </View>
    );
  }
  if (!ok) return <Redirect href="/login" />;
  if (redirectTo) return <Redirect href={redirectTo as never} />;
  return (
    <React.Fragment key={termsKey}>
      {children}
      <PlanBanner />
      <IncomingCallListener />
      {role ? <PushTapRouter role={role} /> : null}
    </React.Fragment>
  );
}
