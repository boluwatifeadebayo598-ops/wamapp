import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { StandingOnePage } from '../../../../src/components/StandingOnePage';

/** One-screen Standing for a team member (period, score ring, key tiles, PDF). Full detail is in the PDF. */
export default function StandingReport() {
  const { workerId } = useLocalSearchParams<{ workerId: string }>();
  const id = String(workerId);
  return (
    <StandingOnePage
      workerId={id}
      backHref={`/(national)/team/worker/${id}`}
      whyHref="/(national)/team/standing/why"
    />
  );
}
