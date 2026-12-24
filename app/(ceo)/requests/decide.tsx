import React from 'react';
import { RequestDecideScreen } from '../../../src/components/RequestDecideScreen';

/** HR/Admin and the CEO approve or reject here (managers are view-only). */
export default function RequestDecide() {
  return <RequestDecideScreen base="/(ceo)/requests" />;
}
