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

/**
 * The added and deleted lines of a hunk, each keyed by its sign and text, and by the
 * final-newline marker after it, with its line number.
 */
function changeLines(hunk: PatchFile['hunks'][number]) {
  let oldLine = hunk.metadata.oldStart;
  let newLine = hunk.metadata.newStart;
  const lines: { side: DiffSide; line: number; key: string }[] = [];
  // The added or deleted line the raw line before this one held, which a marker belongs to.
  let previous: (typeof lines)[number] | undefined;
  for (const text of hunk.raw.split('\n').slice(1)) {
    if (text.startsWith('\\')) {
      if (previous) previous.key += `\n${text}`;
      continue;
    }
    previous = undefined;
    if (text.startsWith('-')) previous = { side: 'old', line: oldLine++, key: text };
    else if (text.startsWith('+')) previous = { side: 'new', line: newLine++, key: text };
    else if (text.startsWith(' ')) {
      oldLine += 1;
      newLine += 1;
    }
    if (previous) lines.push(previous);
  }
  return lines;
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
  const previousFiles = parsePatch(previousPatch);
  const previous = countByPath(previousFiles);
  const currentFiles = parsePatch(currentPatch);
  const current = countByPath(currentFiles);
  const lastRecord = new Map(currentFiles.map((file) => [file.path, file]));
  const empty = { hunks: new Map<string, number>(), headers: new Map<string, number>() };
  const kept = (now: Map<string, number>, before: Map<string, number>, text: string) =>
    (now.get(text) ?? 0) <= (before.get(text) ?? 0);
  // Per path, the added and deleted lines of the earlier hunks the current patch no longer has,
  // counted by sign and text: what the reviewer saw of the hunks a revision changed.
  const earlierLines = new Map<string, Map<string, number>>();
  // Per path, how many more copies of each earlier hunk text the current patch lacks.
  const revised = new Map<string, Map<string, number>>();
  for (const file of previousFiles) {
    const now = current.get(file.path) ?? empty;
    const before = previous.get(file.path) ?? empty;
    const left =
      revised.get(file.path) ??
      new Map([...before.hunks].map(([text, count]) => [text, count - (now.hunks.get(text) ?? 0)]));
    revised.set(file.path, left);
    const lines = earlierLines.get(file.path) ?? new Map<string, number>();
    earlierLines.set(file.path, lines);
    for (const hunk of file.hunks) {
      const count = left.get(hunkText(hunk.raw)) ?? 0;
      if (count <= 0) continue;
      left.set(hunkText(hunk.raw), count - 1);
      for (const { key } of changeLines(hunk)) lines.set(key, (lines.get(key) ?? 0) + 1);
    }
  }
  const files = currentFiles.map((file): FileDelta => {
    const now = current.get(file.path) ?? empty;
    const before = previous.get(file.path) ?? empty;
    const pool = earlierLines.get(file.path) ?? new Map<string, number>();
    const unchangedLines = { old: [] as number[], new: [] as number[] };
    const unchanged = file.hunks.map((hunk) => kept(now.hunks, before.hunks, hunkText(hunk.raw)));
    for (const [index, hunk] of file.hunks.entries())
      for (const { side, line, key } of changeLines(hunk)) {
        if (!unchanged[index]) {
          const count = pool.get(key) ?? 0;
          if (count === 0) continue;
          pool.set(key, count - 1);
        }
        unchangedLines[side].push(line);
      }
    let removedHunks = 0;
    let droppedLines = 0;
    if (lastRecord.get(file.path) === file) {
      for (const [text, count] of before.hunks)
        removedHunks += Math.max(0, count - (now.hunks.get(text) ?? 0));
      for (const count of pool.values()) droppedLines += count;
    }
    return {
      path: file.path,
      unchanged,
      headerUnchanged: kept(now.headers, before.headers, headerText(file)),
      removedHunks,
      unchangedLines,
      droppedLines,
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
        unchangedLines: {
          old: [...deleted.unchangedLines.old, ...delta.unchangedLines.old],
          new: [...deleted.unchangedLines.new, ...delta.unchangedLines.new],
        },
        droppedLines: deleted.droppedLines + delta.droppedLines,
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
