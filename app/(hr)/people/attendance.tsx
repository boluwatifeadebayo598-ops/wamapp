import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { WorkerAttendanceHistory } from '../../../src/components/WorkerAttendanceHistory';
import { firstParam } from '../../../src/utils/params';

export default function HrWorkerAttendance() {
  const params = useLocalSearchParams<{ workerId?: string }>();
  const workerId = firstParam(params.workerId) ?? '';
  return (
    <WorkerAttendanceHistory
      workerId={workerId}
      backHref={workerId ? `/(hr)/people/${workerId}` : '/(hr)/people'}
    />
  );
}
