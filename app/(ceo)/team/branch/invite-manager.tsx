import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { BranchManagerInvite } from '../../../../src/components/BranchManagerInvite';

export default function InviteBranchManager() {
  const { branchId, branchName } = useLocalSearchParams<{ branchId: string; branchName?: string }>();
  const back = `/(ceo)/team/branch/${branchId}`;
  return <BranchManagerInvite branchId={String(branchId)} branchName={String(branchName || 'this branch')} backHref={back} doneHref={back} />;
}
