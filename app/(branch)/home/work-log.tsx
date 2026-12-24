import React from 'react';
import { WorkLogScreen } from '../../../src/components/WorkLogScreen';

/** Write my work log (everyone except the CEO) and open the team log. Back pops to the previous screen. */
export default function BranchWorkLog() {
  return <WorkLogScreen scope="me" homeHref="/(branch)/home" otherHref="/(branch)/home/work-log-team" />;
}
