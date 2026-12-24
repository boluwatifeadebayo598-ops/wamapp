import React, { useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { IssueTicketForm } from '../../../src/components/IssueTicketForm';
import { getIssueFromHome, setIssueFromHome, setOnTicketsIssue } from '../../../src/utils/hrNav';
import { isFromHome } from '../../../src/utils/navOrigin';

export default function TicketsIssueTicket() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromHome = isFromHome(from) || getIssueFromHome();

  useEffect(() => {
    setOnTicketsIssue(true);
    return () => {
      setOnTicketsIssue(false);
    };
  }, []);

  const goBack = () => {
    setOnTicketsIssue(false);
    setIssueFromHome(false);
    router.dismissTo((fromHome ? '/(hr)/home' : '/(hr)/tickets') as never);
  };

  return (
    <IssueTicketForm
      onBack={goBack}
      onIssued={(ticketId) => {
        setOnTicketsIssue(false);
        setIssueFromHome(false);
        router.replace({
          pathname: `/(hr)/tickets/${ticketId}`,
          params: fromHome ? { from: 'home' } : {},
        } as never);
      }}
    />
  );
}
