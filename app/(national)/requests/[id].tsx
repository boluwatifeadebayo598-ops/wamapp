import React from 'react';
import { RequestDetailScreen } from '../../../src/components/RequestDetailScreen';

export default function RequestDetail() {
  return <RequestDetailScreen base="/(national)/requests" canDecide={false} />;
}
