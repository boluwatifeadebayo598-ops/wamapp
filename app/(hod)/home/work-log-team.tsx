import React from 'react';
import { WorkLogScreen } from '../../../src/components/WorkLogScreen';

/** Read the work log of the people under me (the database decides who). Back pops to the previous screen. */
export default function HodTeamWorkLog() {
  return <WorkLogScreen scope="team" homeHref="/(hod)/home" otherHref="/(hod)/home/work-log" chatsBase="/(hod)/chats" />;
}
