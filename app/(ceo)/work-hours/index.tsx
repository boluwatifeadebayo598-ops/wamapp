import React from 'react';
import { ShiftsManager } from '../../../src/components/ShiftsManager';

/** CEO: Working hours & shifts, opened DIRECTLY (its own stack: never lands on Structure first). Back = Home. */
export default function WorkHours() {
  return <ShiftsManager backHref="/(ceo)/home" homeHref="/(ceo)/home" replace canEditTimeZone />;
}
