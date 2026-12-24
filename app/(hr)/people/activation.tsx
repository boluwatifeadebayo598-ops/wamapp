import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { InviteTeammateForm } from '../../../src/components/InviteTeammateForm';
import { useNeedsCeo } from '../../../src/lib/orgSetup';

export default function Activation() {
  const { from, role } = useLocalSearchParams<{ from?: string; role?: string }>();
  // The Admin who set the organisation up can invite its CEO until one exists.
  const { needsCeo } = useNeedsCeo();
  return <InviteTeammateForm inviter="hr" base="/(hr)" from={from} offerCeo={needsCeo} initialRole={role === 'ceo' ? 'CEO' : undefined} />;
}
