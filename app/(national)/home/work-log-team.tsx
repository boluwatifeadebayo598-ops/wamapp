import React from 'react';
import { WorkLogScreen } from '../../../src/components/WorkLogScreen';

/** Read the work log of the people under me (the database decides who). Back pops to the previous screen. */
export default function NationalTeamWorkLog() {
  return <WorkLogScreen scope="team" homeHref="/(national)/home" otherHref="/(national)/home/work-log" chatsBase="/(national)/chats" />;
}
