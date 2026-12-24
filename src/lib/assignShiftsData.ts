import { listPeopleForShifts, listShifts, loadPolicy, type OrgPolicy, type Shift } from './companyPolicy';

export type AssignShiftsBundle = { policy: OrgPolicy; shifts: Shift[]; byPerson: Record<string, string | null>; live: boolean };

/** Company policy + the shifts + who is on which shift (one cached read shared by Home and the Assign shifts screens). */
export async function loadAssignShiftsBundle(): Promise<AssignShiftsBundle> {
  const [{ policy, live }, { rows }, { rows: ppl }] = await Promise.all([loadPolicy(), listShifts(), listPeopleForShifts()]);
  const byPerson: Record<string, string | null> = {};
  for (const p of ppl) byPerson[p.id] = p.shiftId;
  return { policy, shifts: rows, byPerson, live };
}
