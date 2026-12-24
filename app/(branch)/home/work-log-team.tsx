import React from 'react';
import { WorkLogScreen } from '../../../src/components/WorkLogScreen';

/** Read the work log of the people under me (the database decides who). Back pops to the previous screen. */
export default function BranchTeamWorkLog() {
  return <WorkLogScreen scope="team" homeHref="/(branch)/home" otherHref="/(branch)/home/work-log" chatsBase="/(branch)/chats" />;
}
