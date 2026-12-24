import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { IssueTicketForm } from '../../../src/components/IssueTicketForm';
import { firstParam } from '../../../src/utils/params';

export default function PeopleIssueTicket() {
  const router = useRouter();
  const params = useLocalSearchParams<{ workerId?: string; from?: string }>();
  const workerId = firstParam(params.workerId);
  const from = firstParam(params.from);

  const backToWorker = () => {
    if (workerId) {
      router.dismissTo({
        pathname: '/(hr)/people/[workerId]',
        params: { workerId, ...(from ? { from } : {}) },
      } as never);
      return;
    }
    router.dismissTo(
      (from === 'profile' ? '/(hr)/people?from=profile' : '/(hr)/people') as never
    );
  };

  return (
    <IssueTicketForm
      presetWorkerId={workerId}
      lockWorker
      onBack={backToWorker}
      onIssued={(ticketId) => router.replace(`/(hr)/tickets/${ticketId}` as never)}
    />
  );
}
