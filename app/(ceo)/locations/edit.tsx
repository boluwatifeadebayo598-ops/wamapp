import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { BranchLocationForm } from '../../../src/components/BranchLocationForm';

export default function EditLocation() {
  const { branchId } = useLocalSearchParams<{ branchId: string }>();
  return <BranchLocationForm branchId={String(branchId)} showManager />;
}
