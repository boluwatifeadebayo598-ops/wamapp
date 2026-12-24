import React from 'react';
import { OrgCatalogManager } from '../../../src/components';

export default function CreateDept() {
  return <OrgCatalogManager kind="dept" chooseBranch backHref="/(ceo)/structure" homeHref="/(ceo)/home" />;
}
