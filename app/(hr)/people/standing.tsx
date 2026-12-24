import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { StandingOnePage } from '../../../src/components/StandingOnePage';

/** One-screen Standing for a person HR can see (period, score ring, key tiles, PDF). */
export default function HrStanding() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const id = String(workerId);
  return <StandingOnePage workerId={id} backHref={`/(hr)/people/${id}`} replaceBack whyHref="/(hr)/people/why-standing" />;
}
