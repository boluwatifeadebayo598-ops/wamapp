import { useCallback, useState } from 'react';
import { useSwrFocus } from './useSwrFocus';
import { swrPeek } from '../utils/swrCache';
import { loadAssignShiftsBundle } from '../lib/assignShiftsData';

type Action = { id: string; label: string; route: string };

/**
 * Home quick action "Assign shifts". Companies on fixed hours see "Set up shifts" instead (CEO / HR/Admin: straight to the
 * Working hours screen where shifts are switched on; others open the Assign shifts screen, which explains it).
 * Reads the same cached bundle as the Assign shifts screen, so that screen opens instantly.
 */
export function useShiftsAction(base: string, canSetUp: boolean) {
  const [fixed, setFixed] = useState<boolean>(
    () => (swrPeek<{ policy: { scheduleType: string } }>('assign.shifts.bundle')?.value.policy.scheduleType ?? 'shifts') !== 'shifts',
  );
  useSwrFocus({
    key: 'assign.shifts.bundle',
    load: loadAssignShiftsBundle,
    onData: (r: { policy: { scheduleType: string } }) => setFixed(r.policy.scheduleType !== 'shifts'),
  });
  return useCallback(
    <T extends Action>(list: T[]): T[] =>
      list.map((q) =>
        q.route.endsWith('/assign-shifts') && fixed
          ? { ...q, label: 'Set up shifts', route: canSetUp ? `${base}/work-hours` : q.route }
          : q,
      ),
    [fixed, base, canSetUp],
  );
}
