import { useEffect, useState } from 'react';

import type { DiffResponse } from '../../types/diff';
import { apiFetch } from '../utils/accessToken';

type Delta = NonNullable<DiffResponse['delta']>;

/**
 * Which hunks of a named review changed since its capture version `since`, read again when the
 * capture (`captureKey`) changes. Undefined while loading, and when no version is chosen.
 */
export function useCaptureDelta(
  review: string | undefined,
  since: number | undefined,
  captureKey: string | null,
): { delta?: Delta; error?: string } {
  const key = review !== undefined && since !== undefined ? `${captureKey}|${since}` : null;
  const [state, setState] = useState<{ key: string; delta?: Delta; error?: string } | null>(null);

  useEffect(() => {
    if (key === null || review === undefined || since === undefined) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ review, since: String(since) });
    void (async () => {
      try {
        const response = await apiFetch(`/api/diff?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { delta } = (await response.json()) as DiffResponse;
        setState({ key, delta });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({ key, error: `Could not load the changes since v${since}: ${String(error)}` });
      }
    })();
    return () => controller.abort();
  }, [key, review, since]);

  return state?.key === key ? { delta: state.delta, error: state.error } : {};
}
