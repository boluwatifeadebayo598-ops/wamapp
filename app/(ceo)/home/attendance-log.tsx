import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { AttendanceRecordsScreen } from '../../../src/components/AttendanceRecordsScreen';
import { AttendanceHub } from '../../../src/components/AttendanceHub';
import { firstParam } from '../../../src/utils/params';

/** Attendance by role: My attendance + departments in scope -> department -> its workers. Back always pops to the previous screen. */
export default function CeoAttendanceLog() {
  const p = useLocalSearchParams<{ scope?: string; dept?: string; deptName?: string }>();
  const scope = firstParam(p.scope);
  const HOME = '/(ceo)/home';
  const LOG = '/(ceo)/home/attendance-log';
  if (scope === 'me') return <AttendanceRecordsScreen homeHref={HOME} scope="me" />;
  if (scope === 'dept') {
    return <AttendanceRecordsScreen homeHref={HOME} scope="dept" deptId={firstParam(p.dept) ?? null} title={firstParam(p.deptName) || 'Department'} />;
  }
  return <AttendanceHub teamRole="ceo" logHref={LOG} homeHref={HOME} />;
}
