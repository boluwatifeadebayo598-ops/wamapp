import React from 'react';
import { ShiftsManager } from '../../../src/components/ShiftsManager';

/** HR/Admin: Working hours & shifts, opened DIRECTLY (its own stack). Back = Home. */
export default function HrWorkHours() {
  return <ShiftsManager backHref="/(hr)/home" homeHref="/(hr)/home" replace />;
}
