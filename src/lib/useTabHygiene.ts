import { useMemo } from 'react';
import { useNavigationContainerRef } from 'expo-router';
import { makeTabStackHygiene } from './tabNav';

/** `screenListeners` for a role's <Tabs>: drops visits from other tabs / Home when the tab loses focus (see tabNav.ts). */
export function useTabStackHygiene() {
  const ref = useNavigationContainerRef();
  return useMemo(() => makeTabStackHygiene(() => (ref.isReady() ? ref.getRootState() : undefined), (a) => ref.dispatch(a as never)), [ref]);
}
