import type { AttendanceRecord } from './attendanceRecords';

/** Pure client-side cut of already loaded records (day range, one person, name search). Newest day first order is kept. */
export function filterAttendance(
  records: AttendanceRecord[],
  o: { from: string; to: string; personId?: string | null; search?: string },
): AttendanceRecord[] {
  const q = (o.search ?? '').trim().toLowerCase();
  return records.filter(
    (r) =>
      r.day >= o.from &&
      r.day <= o.to &&
      (!o.personId || r.userId === o.personId) &&
      (!q || r.name.toLowerCase().includes(q)),
  );
}
