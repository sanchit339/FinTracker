import { useCallback, useEffect, useState } from 'react';

type Result<T> = { url: string; generation: number } & (
  | { status: 'success'; data: T }
  | { status: 'error'; httpStatus?: number }
);

// Keep a response tied to the exact request that produced it. During a filter
// change or retry the previous result must never appear under the new filters.
export function useApiQuery<T>(url: string, parse: (value: T) => T) {
  const [generation, setGeneration] = useState(0);
  const [result, setResult] = useState<Result<T>>();
  const reload = useCallback(() => setGeneration((current) => current + 1), []);

  useEffect(() => {
    // Discard the old result even when a user quickly returns to the same URL.
    setResult(undefined);
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await fetch(url, {
          signal,
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
        });
        if (!response.ok) {
          if (!signal.aborted) setResult({ url, generation, status: 'error', httpStatus: response.status });
          return;
        }
        const data = parse(await response.json());
        if (!signal.aborted) setResult({ url, generation, status: 'success', data });
      } catch {
        if (!signal.aborted) setResult({ url, generation, status: 'error' });
      }
    }
    load();
    return () => controller.abort();
  }, [url, generation, parse]);

  const current = result?.url === url && result.generation === generation ? result : undefined;
  return {
    data: current?.status === 'success' ? current.data : undefined,
    loading: !current,
    failed: current?.status === 'error',
    httpStatus: current?.status === 'error' ? current.httpStatus : undefined,
    reload,
  };
}
