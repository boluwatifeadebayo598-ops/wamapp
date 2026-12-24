import { Redirect } from 'expo-router';

/** Old address; the screen now lives at /(ceo)/work-hours (its own stack, opens directly). */
export default function WorkHoursRedirect() {
  return <Redirect href="/(ceo)/work-hours" />;
}
