import { describe, expect, it } from 'vitest';

import { captureDelta, carryLineRange } from './capture-delta.js';
import { GitDiffParser } from './git-diff.js';

function gitFile(
  path: string,
  hunks: string[],
  index = 'index 1111111..2222222 100644',
  modes = '',
): string {
  return `diff --git a/${path} b/${path}\n${modes}${index}\n--- a/${path}\n+++ b/${path}\n${hunks.join('')}`;
}

const hunk = (start: number, removed: string, added: string, context = 'function f()') =>
  `@@ -${start},3 +${start},3 @@ ${context}\n keep\n-${removed}\n+${added}\n keep\n`;

// The line fields of a file with no unchanged hunk, whose changed hunks hold no line an earlier
// revised hunk had, and whose earlier revised hunks left no line out.
const noLines = { unchangedLines: { old: [], new: [] }, droppedLines: 0 };

// A typechange from a file to a symlink, as Git writes it: a deletion record and an addition
// record for the same path.
const deletion =
  'diff --git a/t.txt b/t.txt\ndeleted file mode 100644\nindex 1111111..0000000\n--- a/t.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-hello\n';
const addition =
  'diff --git a/t.txt b/t.txt\nnew file mode 120000\nindex 0000000..2222222\n--- /dev/null\n+++ b/t.txt\n@@ -0,0 +1 @@\n+a.ts\n\\ No newline at end of file\n';

describe('captureDelta', () => {
  it('calls every hunk unchanged after a rebase that only moved hunks and changed blob ids', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'd')]);
    const after = gitFile(
      'src/a.ts',
      [hunk(13, 'a', 'b'), hunk(43, 'c', 'd')],
      'index 3333333..4444444 100644',
    );
    expect(captureDelta(before, after)).toEqual({
      files: [
        {
          path: 'src/a.ts',
          unchanged: [true, true],
          headerUnchanged: true,
          removedHunks: 0,
          unchangedLines: { old: [14, 44], new: [14, 44] },
          droppedLines: 0,
        },
      ],
      removedPaths: [],
    });
  });

  it('marks an edited hunk changed and counts the hunk it replaced as removed', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'd')]);
    const after = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'e')]);
    expect(captureDelta(before, after).files).toEqual([
      {
        path: 'src/a.ts',
        unchanged: [true, false],
        headerUnchanged: true,
        removedHunks: 1,
        // Hunk 1 is unchanged; the revision kept `-c` at old line 41 and dropped `+d`.
        unchangedLines: { old: [11, 41], new: [11] },
        droppedLines: 1,
      },
    ]);
  });

  it('counts a reverted hunk as removed', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'd')]);
    const after = gitFile('src/a.ts', [hunk(10, 'a', 'b')]);
    expect(captureDelta(before, after).files).toEqual([
      {
        path: 'src/a.ts',
        unchanged: [true],
        headerUnchanged: true,
        removedHunks: 1,
        unchangedLines: { old: [11], new: [11] },
        droppedLines: 2,
      },
    ]);
  });

  it('marks a hunk that merged two earlier hunks changed', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(16, 'c', 'd')]);
    const merged =
      '@@ -10,7 +10,7 @@ function f()\n keep\n-a\n+b\n keep\n-x\n+y\n keep\n-c\n+d\n keep\n';
    expect(captureDelta(before, gitFile('src/a.ts', [merged])).files).toEqual([
      {
        path: 'src/a.ts',
        unchanged: [false],
        headerUnchanged: true,
        removedHunks: 2,
        unchangedLines: { old: [11, 15], new: [11, 15] },
        droppedLines: 0,
      },
    ]);
  });

  it('marks a whitespace-only edit changed', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b')]);
    const after = gitFile('src/a.ts', [hunk(10, 'a', 'b ')]);
    expect(captureDelta(before, after).files[0]?.unchanged).toEqual([false]);
  });

  it('marks adding or removing the final newline changed', () => {
    const withNewline = gitFile('src/a.ts', ['@@ -1 +1 @@\n-a\n+b\n']);
    const without = gitFile('src/a.ts', ['@@ -1 +1 @@\n-a\n+b\n\\ No newline at end of file\n']);
    expect(captureDelta(withNewline, without).files[0]?.unchanged).toEqual([false]);
    expect(captureDelta(without, withNewline).files[0]?.unchanged).toEqual([false]);
  });

  it('counts a change to the hunk header context alone as changed', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b', 'function f()')]);
    const after = gitFile('src/a.ts', [hunk(10, 'a', 'b', 'function g()')]);
    expect(captureDelta(before, after).files[0]?.unchanged).toEqual([false]);
  });

  it('marks every copy changed when an edit now appears more often than before', () => {
    const before = gitFile('config.json', [hunk(10, '"timeout": 5', '"timeout": 9', '')]);
    const after = gitFile('config.json', [
      hunk(10, '"timeout": 5', '"timeout": 9', ''),
      hunk(40, '"timeout": 5', '"timeout": 9', ''),
    ]);
    expect(captureDelta(before, after).files).toEqual([
      // No earlier hunk was revised, so no line counts as one the reviewer saw.
      {
        path: 'config.json',
        unchanged: [false, false],
        headerUnchanged: true,
        removedHunks: 0,
        ...noLines,
      },
    ]);
  });

  it('matches by the new path, so a newly renamed file is all changed', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b')]);
    const after = [
      'diff --git a/src/a.ts b/src/b.ts',
      'similarity index 90%',
      'rename from src/a.ts',
      'rename to src/b.ts',
      'index 1111111..2222222 100644',
      '--- a/src/a.ts',
      '+++ b/src/b.ts',
      hunk(10, 'a', 'b'),
    ].join('\n');
    expect(captureDelta(before, after)).toEqual({
      files: [
        {
          path: 'src/b.ts',
          unchanged: [false],
          headerUnchanged: false,
          removedHunks: 0,
          ...noLines,
        },
      ],
      removedPaths: ['src/a.ts'],
    });
  });

  it('ignores a rename similarity percentage that a rebase recomputed', () => {
    const renamed = (similarity: number) =>
      [
        'diff --git a/src/a.ts b/src/b.ts',
        `similarity index ${similarity}%`,
        'rename from src/a.ts',
        'rename to src/b.ts',
        'index 1111111..2222222 100644',
        '--- a/src/a.ts',
        '+++ b/src/b.ts',
        hunk(10, 'a', 'b'),
      ].join('\n');
    expect(captureDelta(renamed(89), renamed(91)).files).toEqual([
      {
        path: 'src/b.ts',
        unchanged: [true],
        headerUnchanged: true,
        removedHunks: 0,
        unchangedLines: { old: [11], new: [11] },
        droppedLines: 0,
      },
    ]);
  });

  it('reports a mode change beside unchanged hunks through the header', () => {
    const modes = 'old mode 100644\nnew mode 100755\n';
    const before = gitFile('s.sh', [hunk(1, 'a', 'b')], 'index 1111111..2222222', modes);
    const after = gitFile('s.sh', [hunk(1, 'a', 'b')]);
    expect(captureDelta(before, after).files).toEqual([
      {
        path: 's.sh',
        unchanged: [true],
        headerUnchanged: false,
        removedHunks: 0,
        unchangedLines: { old: [2], new: [2] },
        droppedLines: 0,
      },
    ]);
  });

  it('compares the records of a typechange, which share a path, and folds them into one', () => {
    expect(captureDelta(deletion + addition, deletion + addition).files).toEqual([
      {
        path: 't.txt',
        unchanged: [true],
        headerUnchanged: true,
        removedHunks: 0,
        unchangedLines: { old: [1], new: [1] },
        droppedLines: 0,
      },
    ]);
    // The folded hunk is unchanged only when both records' hunks are.
    const edited = addition.replace('+a.ts', '+b.ts');
    expect(captureDelta(deletion + addition, deletion + edited).files[0]?.unchanged).toEqual([
      false,
    ]);
  });

  it('gives one entry per file, and one flag per hunk, of the diff the parser serves', () => {
    const other = gitFile('u.txt', [hunk(1, 'a', 'b')]);
    const emptyDeletion =
      'diff --git a/t.txt b/t.txt\ndeleted file mode 100644\nindex e69de29..0000000\n';
    for (const patch of [deletion + addition + other, emptyDeletion + addition + other]) {
      const served = new GitDiffParser().parseStdinDiff(patch).files;
      expect(
        captureDelta(patch, patch).files.map((file) => [file.path, file.unchanged.length]),
      ).toEqual(served.map((file) => [file.path, file.chunks.length]));
    }
  });

  it('finds a typechange hunk in whichever record of its path it now sits', () => {
    // A rebase over an upstream deletion of the file leaves only the addition record.
    expect(captureDelta(deletion + addition, addition).files).toEqual([
      {
        path: 't.txt',
        unchanged: [true],
        headerUnchanged: true,
        removedHunks: 1,
        unchangedLines: { old: [], new: [1] },
        droppedLines: 1,
      },
    ]);
  });

  it('compares a file without hunks, such as a binary file, by its whole record', () => {
    const binary = (newBlob: string) =>
      `diff --git a/logo.png b/logo.png\nindex ${'1'.repeat(40)}..${newBlob} 100644\nBinary files a/logo.png and b/logo.png differ\n`;
    const v1 = binary('2'.repeat(40));
    expect(captureDelta(v1, v1).files).toEqual([
      { path: 'logo.png', unchanged: [], headerUnchanged: true, removedHunks: 0, ...noLines },
    ]);
    expect(captureDelta(v1, binary('3'.repeat(40))).files).toEqual([
      { path: 'logo.png', unchanged: [], headerUnchanged: false, removedHunks: 0, ...noLines },
    ]);
  });
});

describe('captureDelta lines inside a changed hunk', () => {
  it('lists the added and deleted lines a revised hunk kept from the earlier version', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'd')]);
    const revised = '@@ -40,3 +40,4 @@ function f()\n keep\n-c\n+d\n+e\n keep\n';
    const after = gitFile('src/a.ts', [hunk(10, 'a', 'b'), revised]);
    expect(captureDelta(before, after).files[0]).toMatchObject({
      unchanged: [true, false],
      unchangedLines: { old: [11, 41], new: [11, 41] },
      droppedLines: 0,
    });
  });

  it('counts a line whose final newline a revision added or removed as new', () => {
    const marker = '\\ No newline at end of file\n';
    const without = gitFile('a.txt', [`@@ -1,2 +1,2 @@\n keep\n-old\n${marker}+last\n${marker}`]);
    const withNewline = gitFile('a.txt', [`@@ -1,2 +1,2 @@\n keep\n-old\n${marker}+last\n`]);
    for (const [before, after] of [
      [without, withNewline],
      [withNewline, without],
    ] as const)
      expect(captureDelta(before, after).files[0]).toMatchObject({
        unchanged: [false],
        unchangedLines: { old: [2], new: [] },
        droppedLines: 1,
      });
  });

  it('leaves a marker after a context line off the added or deleted line before it', () => {
    const marker = '\\ No newline at end of file\n';
    const before = gitFile('a.txt', [`@@ -1,2 +1,2 @@\n-old\n+new\n last\n`]);
    const after = gitFile('a.txt', [`@@ -1,2 +1,2 @@\n-old\n+new\n last\n${marker}`]);
    expect(captureDelta(before, after).files[0]).toMatchObject({
      unchanged: [false],
      unchangedLines: { old: [1], new: [1] },
      droppedLines: 0,
    });
  });

  it('takes no line from a hunk the current patch still has', () => {
    const before = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'd')]);
    const after = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'a', 'b', 'function g()')]);
    expect(captureDelta(before, after).files[0]).toMatchObject({
      unchanged: [true, false],
      unchangedLines: { old: [11], new: [11] },
      droppedLines: 2,
    });
  });
});

describe('carryLineRange', () => {
  const v1 = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'd')]);

  it('moves a line of an unchanged hunk by the offset a rebase gave that hunk', () => {
    const rebased = gitFile(
      'src/a.ts',
      [hunk(13, 'a', 'b'), hunk(43, 'c', 'd')],
      'index 3333333..4444444 100644',
    );
    const carry = carryLineRange(v1, rebased);
    expect(carry('src/a.ts', 'new', 11)).toBe(14);
    expect(carry('src/a.ts', 'old', 41)).toBe(44);
    expect(carry('src/a.ts', 'new', { start: 10, end: 12 })).toEqual({ start: 13, end: 15 });
  });

  it('carries nothing from an edited hunk, a line outside every hunk, or another file', () => {
    const edited = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(40, 'c', 'e')]);
    const carry = carryLineRange(v1, edited);
    expect(carry('src/a.ts', 'new', 11)).toBe(11);
    expect(carry('src/a.ts', 'new', 41)).toBeUndefined();
    expect(carry('src/a.ts', 'new', 25)).toBeUndefined();
    expect(carry('src/b.ts', 'new', 11)).toBeUndefined();
    // A range that leaves its hunk is not carried.
    expect(carry('src/a.ts', 'new', { start: 11, end: 20 })).toBeUndefined();
  });

  it('carries nothing when the hunk occurs more than once, so the pairing is ambiguous', () => {
    const repeated = gitFile('src/a.ts', [hunk(10, 'a', 'b'), hunk(60, 'a', 'b')]);
    expect(carryLineRange(v1, repeated)('src/a.ts', 'new', 11)).toBeUndefined();
  });
});
