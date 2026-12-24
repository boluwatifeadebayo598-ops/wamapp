import { Stack } from 'expo-router';
import { colors } from '../../../src/theme/tokens';

export default function TicketsStack() {
  return (
    <Stack
      initialRouteName="index"
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
    />
  );
}
