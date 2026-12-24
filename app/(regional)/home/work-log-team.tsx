import React from 'react';
import { WorkLogScreen } from '../../../src/components/WorkLogScreen';

/** Read the work log of the people under me (the database decides who). Back pops to the previous screen. */
export default function RegionalTeamWorkLog() {
  return <WorkLogScreen scope="team" homeHref="/(regional)/home" otherHref="/(regional)/home/work-log" chatsBase="/(regional)/chats" />;
}
