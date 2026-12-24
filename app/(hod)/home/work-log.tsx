import React from 'react';
import { WorkLogScreen } from '../../../src/components/WorkLogScreen';

/** Write my work log (everyone except the CEO) and open the team log. Back pops to the previous screen. */
export default function HodWorkLog() {
  return <WorkLogScreen scope="me" homeHref="/(hod)/home" otherHref="/(hod)/home/work-log-team" />;
}
