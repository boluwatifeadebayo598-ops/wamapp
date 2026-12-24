/** Pure rule (unit-tested in scripts/test-ui-rules.mjs): the branch comparison is only for a KNOWN branch count of 2+. */
export function shouldShowBranchComparison(branchCount: number | null | undefined): boolean {
  return typeof branchCount === 'number' && Number.isFinite(branchCount) && branchCount >= 2;
}
