import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DiffResponse } from '../../types/diff';

import { useCaptureDelta } from './useCaptureDelta';

afterEach(() => vi.unstubAllGlobals());

const delta: NonNullable<DiffResponse['delta']> = {
  since: 2,
  files: [
    {
      path: 'a.ts',
      unchanged: [true],
      headerUnchanged: true,
      removedHunks: 0,
      unchangedLines: { old: [], new: [] },
      droppedLines: 0,
    },
  ],
  removedPaths: [],
};

describe('useCaptureDelta', () => {
  it('reads the delta for the chosen version of the named review', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ files: [], delta })));
    vi.stubGlobal('fetch', fetch);
    const { result } = renderHook(() => useCaptureDelta('task', 2, '3:abc'));
    await waitFor(() => expect(result.current.delta).toEqual(delta));
    expect(String(fetch.mock.calls[0]?.[0])).toContain('/api/diff?review=task&since=2');
  });

  it('reads nothing when no version is chosen', () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const { result } = renderHook(() => useCaptureDelta('task', undefined, '3:abc'));
    expect(result.current).toEqual({});
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports a failed read instead of showing every hunk as new', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response('{}', { status: 404 })),
    );
    const { result } = renderHook(() => useCaptureDelta('task', 2, '3:abc'));
    await waitFor(() =>
      expect(result.current.error).toContain('Could not load the changes since v2'),
    );
  });
});
