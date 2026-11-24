import type { CommentThread, DiffChunk, FileDelta } from '../../types/diff';

import { lineHasComment, type PresentationChunk } from './ignoreWhitespace';

/**
 * Hides the chunks of one file that capture version `since` already had, keeping every chunk at
 * its index so the cursor, threads and navigation still address the same chunks. A chunk merged
 * from several hunks by expansion is hidden only when all of them are unchanged; a chunk holding a
 * comment thread, or one with a hunk the reviewer revealed, stays shown. The file is unchanged when
 * its header is, it lost no hunk the earlier version had, and it shows no chunk.
 */
export function hideUnchangedChunks<T extends DiffChunk & { originalIndices?: number[] }>(
  chunks: PresentationChunk<T>[],
  delta: FileDelta,
  since: number,
  threads: CommentThread[],
  revealed: number[],
): { chunks: PresentationChunk<T>[]; unchanged: boolean } {
  const hasComment = lineHasComment(threads);
  const shown = chunks.map((chunk, index) => {
    const hunks = chunk.originalIndices ?? [index];
    const keep =
      hunks.some((hunk) => revealed.includes(hunk)) ||
      !hunks.every((hunk) => delta.unchanged[hunk] === true) ||
      (chunk.snapshotLines ?? chunk.lines).some(hasComment);
    return keep ? chunk : { ...chunk, lines: [], unchangedSince: since };
  });
  return {
    chunks: shown,
    unchanged:
      delta.headerUnchanged &&
      delta.removedHunks === 0 &&
      shown.every((chunk) => chunk.unchangedSince !== undefined),
  };
}
