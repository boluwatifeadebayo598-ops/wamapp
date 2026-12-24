import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { AttendanceRecordsScreen } from '../../../src/components/AttendanceRecordsScreen';
import { firstParam } from '../../../src/utils/params';

/** Attendance by role: My attendance row + flat list of my department workers. Back always pops to the previous screen. */
export default function HodAttendanceLog() {
  const p = useLocalSearchParams<{ scope?: string; dept?: string; deptName?: string }>();
  const scope = firstParam(p.scope);
  const HOME = '/(hod)/home';
  const LOG = '/(hod)/home/attendance-log';
  if (scope === 'me') return <AttendanceRecordsScreen homeHref={HOME} scope="me" />;
  return <AttendanceRecordsScreen homeHref={HOME} scope="team" title="Attendance" myAttendanceHref={`${LOG}?scope=me`} />;
}
