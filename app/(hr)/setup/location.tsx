import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { BranchLocationForm } from '../../../src/components/BranchLocationForm';

/** HR fixes the map position of their branch (branches_update_ceo_hr allows HR to update branch rows). */
export default function HrSetBranchLocation() {
  const { branchId } = useLocalSearchParams<{ branchId: string }>();
  return <BranchLocationForm branchId={String(branchId)} showManager={false} title="Set branch location" />;
}
