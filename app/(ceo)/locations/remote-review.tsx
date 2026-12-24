import React from 'react';
import { RemoteReviewScreen } from '../../../src/components/RemoteReviewScreen';

/** The CEO approves / rejects Remote day, Lateness and Home location requests, like HR/Admin. */
export default function CeoRemoteReview() {
  return <RemoteReviewScreen listHref="/(ceo)/locations/remote-pending" title="Review remote" canDecide />;
}
