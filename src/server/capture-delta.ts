import type { CaptureDelta, DiffLineRange, DiffSide, FileDelta } from '../types/diff.js';

import { parsePatch } from './review-capture.js';

/**
 * A hunk's raw lines, final-newline marker included, and its header's context text, without
 * the line numbers a rebase shifts.
 */
function hunkText(raw: string): string {
  return raw.replace(/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/, '@@');
}

type PatchFile = ReturnType<typeof parsePatch>[number];

function headerText(file: PatchFile): string {
  return file.hunks.length === 0
    ? file.raw
    : file.header.replace(/^(?:index .*|(?:dis)?similarity index \d+%)\n/gm, '');
}

/** Per path, how often each hunk text and each header text occurs across the path's records. */
function countByPath(files: PatchFile[]) {
  const byPath = new Map<string, { hunks: Map<string, number>; headers: Map<string, number> }>();
  const add = (counts: Map<string, number>, text: string) =>
    counts.set(text, (counts.get(text) ?? 0) + 1);
  for (const file of files) {
    const counts = byPath.get(file.path) ?? {
      hunks: new Map<string, number>(),
      headers: new Map<string, number>(),
    };
    byPath.set(file.path, counts);
    for (const hunk of file.hunks) add(counts.hunks, hunkText(hunk.raw));
    add(counts.headers, headerText(file));
  }
  return byPath;
}

/**
 * Compares two patches path by path. Git can write two records for one path (a typechange), so
 * a path's hunks are compared across all its records. Each earlier occurrence accounts for at
 * most one current one, so when a hunk or header occurs more often than before, every copy counts
 * as changed: which copy is new cannot be told.
 */
export function captureDelta(previousPatch: string, currentPatch: string): CaptureDelta {
  const previous = countByPath(parsePatch(previousPatch));
  const currentFiles = parsePatch(currentPatch);
  const current = countByPath(currentFiles);
  const lastRecord = new Map(currentFiles.map((file) => [file.path, file]));
  const empty = { hunks: new Map<string, number>(), headers: new Map<string, number>() };
  const kept = (now: Map<string, number>, before: Map<string, number>, text: string) =>
    (now.get(text) ?? 0) <= (before.get(text) ?? 0);
  const files = currentFiles.map((file): FileDelta => {
    const now = current.get(file.path) ?? empty;
    const before = previous.get(file.path) ?? empty;
    let removedHunks = 0;
    if (lastRecord.get(file.path) === file)
      for (const [text, count] of before.hunks)
        removedHunks += Math.max(0, count - (now.hunks.get(text) ?? 0));
    return {
      path: file.path,
      unchanged: file.hunks.map((hunk) => kept(now.hunks, before.hunks, hunkText(hunk.raw))),
      headerUnchanged: kept(now.headers, before.headers, headerText(file)),
      removedHunks,
    };
  });
  return {
    files: foldTypeChanges(currentFiles, files),
    removedPaths: [...previous.keys()].filter((path) => !current.has(path)),
  };
}

/**
 * `GitDiffParser` shows a typechange's deletion record and the addition record after it as one
 * file, with one hunk spanning both when each side has one. Fold the delta the same way, so its
 * entries pair with the files the page is served.
 */
function foldTypeChanges(records: PatchFile[], deltas: FileDelta[]): FileDelta[] {
  const folded: FileDelta[] = [];
  for (const [index, delta] of deltas.entries()) {
    const record = records[index];
    const before = records[index - 1];
    const deleted = folded.at(-1);
    if (
      deleted &&
      before?.path === record?.path &&
      /^deleted file mode /m.test(before?.header ?? '') &&
      /^new file mode /m.test(record?.header ?? '')
    ) {
      const flags = [...deleted.unchanged, ...delta.unchanged];
      folded[folded.length - 1] = {
        path: delta.path,
        unchanged:
          deleted.unchanged.length > 0 && delta.unchanged.length > 0
            ? [flags.every(Boolean)]
            : flags,
        headerUnchanged: deleted.headerUnchanged && delta.headerUnchanged,
        removedHunks: deleted.removedHunks + delta.removedHunks,
      };
    } else {
      folded.push(delta);
    }
  }
  return folded;
}

/**
 * Where a line of the earlier patch sits in the current one: when the hunk holding it on its side
 * pairs one-to-one with an identical current hunk, the line moves by that hunk's offset. An edited,
 * repeated or removed hunk, a range that leaves its hunk, and a line outside every hunk (expanded
 * context) give undefined.
 */
export function carryLineRange(
  previousPatch: string,
  currentPatch: string,
): (path: string, side: DiffSide, line: DiffLineRange) => DiffLineRange | undefined {
  const hunksByPath = (patch: string) => {
    const byPath = new Map<string, PatchFile['hunks']>();
    for (const file of parsePatch(patch))
      byPath.set(file.path, [...(byPath.get(file.path) ?? []), ...file.hunks]);
    return byPath;
  };
  const previous = hunksByPath(previousPatch);
  const current = hunksByPath(currentPatch);
  return (path, side, line) => {
    const start = typeof line === 'number' ? line : line.start;
    const end = typeof line === 'number' ? line : line.end;
    const first = (hunk: PatchFile['hunks'][number]) =>
      side === 'old' ? hunk.metadata.oldStart : hunk.metadata.newStart;
    const count = (hunk: PatchFile['hunks'][number]) =>
      side === 'old' ? hunk.metadata.oldLines : hunk.metadata.newLines;
    const earlier = previous.get(path) ?? [];
    const holder = earlier.find(
      (hunk) => first(hunk) <= start && end <= first(hunk) + count(hunk) - 1,
    );
    if (!holder) return undefined;
    const text = hunkText(holder.raw);
    const [match, ...others] = (current.get(path) ?? []).filter(
      (hunk) => hunkText(hunk.raw) === text,
    );
    const repeated = earlier.filter((hunk) => hunkText(hunk.raw) === text).length > 1;
    if (!match || others.length > 0 || repeated) return undefined;
    const offset = first(match) - first(holder);
    return typeof line === 'number'
      ? line + offset
      : { start: line.start + offset, end: line.end + offset };
  };
}
