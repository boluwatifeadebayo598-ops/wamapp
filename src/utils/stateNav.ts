/** Persist Profile → Team so Team root can Back to Profile across dept drills. */
let teamFromProfile = false;

export function setTeamFromProfile(value: boolean) {
  teamFromProfile = value;
}

export function useTeamFromProfile() {
  return teamFromProfile;
}
