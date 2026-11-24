import type { CommentThread, DiffChunk, FileDelta } from '../../types/diff';

import { lineHasComment, type PresentationChunk } from './ignoreWhitespace';

/**
 * Hides the chunks of one file that capture version `since` already had, keeping every chunk at
 * its index so the cursor, threads and navigation still address the same chunks. A chunk merged
 * from several hunks by expansion is hidden only when all of them are unchanged; a chunk holding an
 * unresolved comment thread, or one with a hunk the reviewer revealed, stays shown. The file is
 * unchanged when its header is, it lost no hunk the earlier version had, and it shows no chunk.
 */
export function hideUnchangedChunks<T extends DiffChunk & { originalIndices?: number[] }>(
  chunks: PresentationChunk<T>[],
  delta: FileDelta,
  since: number,
  threads: CommentThread[],
  // Hunks the reviewer revealed, by index in the file's patch, or 'all' for the whole file.
  revealed: number[] | 'all',
): { chunks: PresentationChunk<T>[]; unchanged: boolean } {
  // A resolved discussion is finished, so it collapses with its hunk; Show or a link reveals it.
  const hasComment = lineHasComment(threads.filter((thread) => !thread.resolution?.resolved));
  const shown = chunks.map((chunk, index) => {
    const hunks = chunk.originalIndices ?? [index];
    if (!hunks.every((hunk) => delta.unchanged[hunk] === true)) return chunk;
    const keep =
      revealed === 'all' ||
      hunks.some((hunk) => revealed.includes(hunk)) ||
      (chunk.snapshotLines ?? chunk.lines).some(hasComment);
    // A kept unchanged chunk is labeled, so it does not read as new work.
    return keep
      ? { ...chunk, unchangedShownSince: since }
      : { ...chunk, lines: [], unchangedSince: since };
  });
  return {
    chunks: shown,
    unchanged:
      revealed !== 'all' &&
      delta.headerUnchanged &&
      delta.removedHunks === 0 &&
      shown.every((chunk) => chunk.unchangedSince !== undefined),
  };
}
