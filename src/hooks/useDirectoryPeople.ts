import { useState } from 'react';
import { listDirectoryPeople, type DirectoryPerson } from '../lib/chat';
import { useSwrFocus } from './useSwrFocus';

type Result = Awaited<ReturnType<typeof listDirectoryPeople>>;

/**
 * People you can message (DM directory) or add to a group. Cache-first: the list you saw last time paints on the first frame,
 * a refresh runs behind it. `loading` is true only the very first time (nothing cached yet).
 */
export function useDirectoryPeople(forGroup: boolean): {
  people: DirectoryPerson[];
  live: boolean;
  loading: boolean;
  error: string | null;
  retry: () => void;
} {
  const [people, setPeople] = useState<DirectoryPerson[]>([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const { loading } = useSwrFocus<Result>({
    key: forGroup ? 'chat.dir.g' : 'chat.dir.d',
    load: () => listDirectoryPeople({ forGroup }),
    staleMs: 60_000,
    tick,
    onData: (d) => {
      setPeople(d.people);
      setLive(d.live);
      setError(d.error ?? null);
    },
    onSoftError: (d) => setError(d.error ?? null),
  });
  return { people, live, loading, error, retry: () => setTick((t) => t + 1) };
}
