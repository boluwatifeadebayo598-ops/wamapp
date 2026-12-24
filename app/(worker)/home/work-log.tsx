import React from 'react';
import { WorkLogScreen } from '../../../src/components/WorkLogScreen';

/** Write my work log (everyone except the CEO). Back pops to the previous screen. */
export default function WorkerWorkLog() {
  return <WorkLogScreen scope="me" homeHref="/(worker)/home" />;
}
