import type { CommentThread, DiffChunk, DiffLine, FileDelta } from '../../types/diff';

import { lineHasComment, type PresentationChunk, type PresentationLine } from './ignoreWhitespace';

/**
 * Hides the chunks of one file that capture version `since` already had, keeping every chunk at
 * its index so the cursor, threads and navigation still address the same chunks. A chunk merged
 * from several hunks by expansion is hidden only when all of them are unchanged; a chunk holding an
 * unresolved comment thread, or one with a hunk the reviewer revealed, stays shown. The file is
 * unchanged when its header is, it lost no hunk the earlier version had, and it shows no chunk.
 * In a changed chunk that holds a line the earlier version had, every added and deleted line is
 * marked as one it had or one that is new.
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
  const seenOld = new Set<number | undefined>(delta.unchangedLines.old);
  const seenNew = new Set<number | undefined>(delta.unchangedLines.new);
  const seen = (line: DiffLine) =>
    line.type === 'delete' ? seenOld.has(line.oldLineNumber) : seenNew.has(line.newLineNumber);
  const changes = (line: DiffLine) => line.type === 'add' || line.type === 'delete';
  const shown = chunks.map((chunk, index) => {
    const hunks = chunk.originalIndices ?? [index];
    if (!hunks.every((hunk) => delta.unchanged[hunk] === true)) {
      if (!chunk.lines.some((line) => changes(line) && seen(line))) return chunk;
      const lines = chunk.lines.map((line): PresentationLine => {
        if (!changes(line)) return line;
        return seen(line) ? { ...line, seenSince: since } : { ...line, newSince: since };
      });
      return { ...chunk, lines };
    }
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

/**
 * How a line of a changed chunk shows whether the earlier version had it: `dim` fades the line's
 * text when it did, and `bar` draws a bar at the left edge of the code when the line is new. The
 * dimming goes on the text, not the cell, so the cell's cursor and selection overlays keep their
 * strength.
 */
export function sinceMark(line: DiffLine | undefined): {
  dim: string;
  bar: string;
  title?: string;
} {
  const marked = line as PresentationLine | undefined;
  if (marked?.seenSince !== undefined)
    return { dim: 'opacity-60', bar: '', title: `Already in v${marked.seenSince}` };
  if (marked?.newSince !== undefined)
    return {
      dim: '',
      bar: 'shadow-[inset_3px_0_0_var(--color-blue-500)]',
      title: `New since v${marked.newSince}`,
    };
  return { dim: '', bar: '' };
}
