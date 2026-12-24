import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { InviteTeammateForm } from '../../../src/components/InviteTeammateForm';

export default function Activation() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  return <InviteTeammateForm inviter="national" base="/(national)" from={from} />;
}
