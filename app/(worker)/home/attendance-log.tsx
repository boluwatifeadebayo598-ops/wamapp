import React from 'react';
import { AttendanceRecordsScreen } from '../../../src/components/AttendanceRecordsScreen';

/** Worker: only their own days (check-in/out, late, early, absent). Back pops to where they came from. */
export default function WorkerAttendanceLog() {
  return <AttendanceRecordsScreen homeHref="/(worker)/home" scope="me" />;
}
