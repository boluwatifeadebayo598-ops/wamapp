import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { StandingOnePage } from '../../../src/components/StandingOnePage';
import { isFromHome } from '../../../src/utils/navOrigin';

/** A worker's OWN standing (the server only ever returns the caller's own data for this): one screen + PDF. */
export default function WorkerStanding() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const backHref = isFromHome(from) ? '/(worker)/home' : '/(worker)/profile';
  return (
    <StandingOnePage
      workerId={null}
      title="My standing"
      backHref={backHref}
      homeHref="/(worker)/home"
      replaceBack
    />
  );
}
