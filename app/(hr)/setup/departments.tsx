import React from 'react';
import { OrgCatalogManager } from '../../../src/components';

export default function HrDepartments() {
  return <OrgCatalogManager kind="dept" backHref="/(hr)/home" homeHref="/(hr)/home" />;
}
