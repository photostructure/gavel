import { describe, expect, it } from 'vitest';

import type { CommentThread, DiffChunk, FileDelta } from '../../types/diff';

import { hideUnchangedChunks } from './changesSince';
import type { PresentationLine } from './ignoreWhitespace';

const chunk = (newStart: number, originalIndices?: number[]) => ({
  header: `@@ -${newStart},2 +${newStart},2 @@`,
  oldStart: newStart,
  oldLines: 2,
  newStart,
  newLines: 2,
  lines: [
    { type: 'delete' as const, content: 'a', oldLineNumber: newStart },
    { type: 'add' as const, content: 'b', newLineNumber: newStart },
  ],
  ...(originalIndices ? { originalIndices } : {}),
});

const delta = (unchanged: boolean[], headerUnchanged = true): FileDelta => ({
  path: 'src/a.ts',
  unchanged,
  headerUnchanged,
  removedHunks: 0,
  unchangedLines: { old: [], new: [] },
  droppedLines: 0,
});

const thread = (line: number): CommentThread => ({
  id: `t${line}`,
  file: 'src/a.ts',
  line,
  side: 'new',
  messages: [],
  createdAt: '',
  updatedAt: '',
});

const hidden = (chunks: Array<DiffChunk & { unchangedSince?: number }>) =>
  chunks.map((each) => each.unchangedSince ?? null);

describe('hideUnchangedChunks', () => {
  it('keeps every chunk in place and empties the ones the earlier version had', () => {
    const result = hideUnchangedChunks([chunk(1), chunk(20)], delta([true, false]), 2, [], []);
    expect(hidden(result.chunks)).toEqual([2, null]);
    expect(result.chunks[0]?.lines).toEqual([]);
    expect(result.chunks[1]?.lines).toHaveLength(2);
    expect(result.unchanged).toBe(false);
  });

  it('keeps a chunk that holds a comment thread shown', () => {
    const result = hideUnchangedChunks(
      [chunk(1), chunk(20)],
      delta([true, true]),
      2,
      [thread(20)],
      [],
    );
    expect(hidden(result.chunks)).toEqual([2, null]);
    expect(result.unchanged).toBe(false);
  });

  it('hides a chunk whose only thread is resolved', () => {
    const resolved = { ...thread(20), resolution: { resolved: true, updatedAt: '' } };
    const result = hideUnchangedChunks(
      [chunk(1), chunk(20)],
      delta([true, true]),
      2,
      [resolved],
      [],
    );
    expect(hidden(result.chunks)).toEqual([2, 2]);
    expect(result.unchanged).toBe(true);
  });

  it('hides a merged chunk only when every hunk in it is unchanged', () => {
    const merged = [chunk(1, [0, 1]), chunk(40, [2])];
    expect(
      hidden(hideUnchangedChunks(merged, delta([true, false, true]), 2, [], []).chunks),
    ).toEqual([null, 2]);
  });

  it('shows a chunk the reviewer revealed, by the index of its first hunk', () => {
    const result = hideUnchangedChunks([chunk(1), chunk(20)], delta([true, true]), 2, [], [1]);
    expect(hidden(result.chunks)).toEqual([2, null]);
    expect(result.unchanged).toBe(false);
  });

  it('calls a file unchanged when every chunk is hidden and its header is unchanged', () => {
    expect(hideUnchangedChunks([chunk(1)], delta([true]), 2, [], []).unchanged).toBe(true);
    expect(hideUnchangedChunks([chunk(1)], delta([true], false), 2, [], []).unchanged).toBe(false);
    // A file without hunks, such as a binary file, goes by its header.
    expect(hideUnchangedChunks([], delta([]), 2, [], []).unchanged).toBe(true);
  });

  it('keeps a merged chunk shown when the reviewer revealed any hunk in it', () => {
    const merged = [chunk(1, [0, 1])];
    expect(hidden(hideUnchangedChunks(merged, delta([true, true]), 2, [], [1]).chunks)).toEqual([
      null,
    ]);
  });

  it('keeps a file shown when the earlier version had hunks it no longer has', () => {
    const removed = { ...delta([true]), removedHunks: 1 };
    expect(hideUnchangedChunks([chunk(1)], removed, 2, [], []).unchanged).toBe(false);
  });

  it('labels an unchanged chunk that a thread or a reveal keeps shown', () => {
    const result = hideUnchangedChunks(
      [chunk(1), chunk(20), chunk(40)],
      delta([true, true, false]),
      2,
      [thread(20)],
      [0],
    );
    expect(result.chunks.map((each) => each.unchangedShownSince ?? null)).toEqual([2, 2, null]);
    expect(hidden(result.chunks)).toEqual([null, null, null]);
  });

  it('shows every chunk of a file the reviewer revealed whole, labeling the unchanged ones', () => {
    const result = hideUnchangedChunks([chunk(1)], delta([true]), 2, [], 'all');
    expect(result.chunks.map((each) => each.unchangedShownSince ?? null)).toEqual([2]);
    expect(result.unchanged).toBe(false);
    // A file without hunks, such as a binary file, shows too.
    expect(hideUnchangedChunks([], delta([]), 2, [], 'all').unchanged).toBe(false);
  });

  it('marks which lines of a changed chunk the earlier version had and which are new', () => {
    const revised = {
      ...chunk(20),
      lines: [
        { type: 'normal' as const, content: 'keep', oldLineNumber: 19, newLineNumber: 19 },
        { type: 'delete' as const, content: 'a', oldLineNumber: 20 },
        { type: 'add' as const, content: 'b', newLineNumber: 20 },
        { type: 'add' as const, content: 'c', newLineNumber: 21 },
      ],
    };
    const result = hideUnchangedChunks(
      [revised],
      { ...delta([false]), unchangedLines: { old: [20], new: [20] } },
      2,
      [],
      [],
    );
    expect(
      result.chunks[0]?.lines.map((line) => [
        (line as PresentationLine).seenSince,
        (line as PresentationLine).newSince,
      ]),
    ).toEqual([
      [undefined, undefined],
      [2, undefined],
      [2, undefined],
      [undefined, 2],
    ]);
  });

  it('leaves a changed chunk unmarked when the earlier version had none of its lines', () => {
    const result = hideUnchangedChunks([chunk(20)], delta([false]), 2, [], []);
    expect(result.chunks[0]?.lines).toEqual(chunk(20).lines);
  });
});
