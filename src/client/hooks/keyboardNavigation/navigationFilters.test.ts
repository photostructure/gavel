import { describe, expect, it } from 'vitest';

import type { DiffFile } from '../../../types/diff';

import { createNavigationFilters } from './navigationFilters';

const chunk = (lines: DiffFile['chunks'][number]['lines']) => ({
  header: '@@ -1 +1 @@',
  oldStart: 1,
  oldLines: 1,
  newStart: 1,
  newLines: 1,
  lines,
});
const line = { type: 'add' as const, content: 'x', newLineNumber: 1 };

describe('file navigation', () => {
  it('stops at the first shown line of a file whose first chunk the changes-since view emptied', () => {
    const files: DiffFile[] = [
      {
        path: 'a.ts',
        status: 'modified',
        additions: 1,
        deletions: 0,
        chunks: [chunk([]), chunk([line])],
      },
    ];
    const { file } = createNavigationFilters(files, new Map(), 'unified', new Set());
    expect(file({ fileIndex: 0, chunkIndex: 1, lineIndex: 0, side: 'right' })).toBe(true);
    expect(file({ fileIndex: 0, chunkIndex: 1, lineIndex: 1, side: 'right' })).toBe(false);
  });
});
