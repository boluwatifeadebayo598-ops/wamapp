import React from 'react';
import { OrgCatalogManager } from '../../../src/components';

export default function CreateRole() {
  return <OrgCatalogManager kind="role" backHref="/(ceo)/structure" homeHref="/(ceo)/home" />;
}
