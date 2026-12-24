import React from 'react';
import { OrgCatalogManager } from '../../../src/components';

export default function HrRoles() {
  return <OrgCatalogManager kind="role" backHref="/(hr)/home" homeHref="/(hr)/home" />;
}
