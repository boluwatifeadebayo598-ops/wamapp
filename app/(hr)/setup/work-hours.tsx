import { Redirect } from 'expo-router';

/** Old address; the screen now lives at /(hr)/work-hours (its own stack, opens directly). */
export default function HrWorkHoursRedirect() {
  return <Redirect href="/(hr)/work-hours" />;
}
