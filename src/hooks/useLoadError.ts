import { useCallback, useState } from 'react';

/**
 * Shared state for "this list failed to load".
 *   const { error, setError, tick, retry } = useLoadError();
 *   - put `tick` in the dependency list of the effect / useCallback that loads the list, so `retry()` re-runs it
 *   - in the loader: `setError(result.error ?? null)`
 *   - in the JSX:   <LoadErrorState error={error} onRetry={retry} hasData={rows.length > 0} />
 */
export function useLoadError() {
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const retry = useCallback(() => {
    setError(null);
    setTick((t) => t + 1);
  }, []);
  return { error, setError, tick, retry };
}
