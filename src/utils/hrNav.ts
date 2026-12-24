import { useSyncExternalStore } from 'react';

let peopleFromProfile = false;
const peopleListeners = new Set<() => void>();

export function setPeopleFromProfile(value: boolean) {
  if (peopleFromProfile === value) return;
  peopleFromProfile = value;
  peopleListeners.forEach((l) => l());
}

export function getPeopleFromProfile() {
  return peopleFromProfile;
}

export function subscribePeopleFromProfile(listener: () => void) {
  peopleListeners.add(listener);
  return () => {
    peopleListeners.delete(listener);
  };
}

export function usePeopleFromProfile() {
  return useSyncExternalStore(subscribePeopleFromProfile, getPeopleFromProfile, getPeopleFromProfile);
}

let onTicketsIssue = false;

export function setOnTicketsIssue(value: boolean) {
  onTicketsIssue = value;
}

export function isOnTicketsIssue() {
  return onTicketsIssue;
}

let issueFromHome = false;

export function setIssueFromHome(value: boolean) {
  issueFromHome = value;
}

export function getIssueFromHome() {
  return issueFromHome;
}
