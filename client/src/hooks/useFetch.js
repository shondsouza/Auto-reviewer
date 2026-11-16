import { useCallback, useEffect, useState } from 'react';

/**
 * Run an async loader and track its state. Re-runs when `fetcher` changes (so wrap it in
 * useCallback with the inputs it depends on) or when `retry()` is called. The previous
 * result stays available as `data` while the next one loads, so the screen does not flash empty.
 * @template T
 * @param {(signal: AbortSignal) => Promise<T>} fetcher
 * @returns {{ data: T|null, error: Error|null, loading: boolean, retry: () => void }}
 */
export function useFetch(fetcher) {
  const [attempt, setAttempt] = useState(0);
  // The result remembers which request produced it. "loading" is derived from that, so no
  // state is set synchronously inside the effect.
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetcher(controller.signal).then(
      (data) => setResult({ fetcher, attempt, data, error: null }),
      (error) => {
        if (!controller.signal.aborted) setResult({ fetcher, attempt, data: null, error });
      },
    );
    return () => controller.abort();
  }, [fetcher, attempt]);

  const current =
    result && result.fetcher === fetcher && result.attempt === attempt ? result : null;
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return {
    data: (current ?? result)?.data ?? null,
    error: current?.error ?? null,
    loading: current === null,
    retry,
  };
}
