import type { CaptureDelta } from '../../types/diff';
import { renderBidiText } from '../utils/bidiControls';

/**
 * At the top of the file list of a recaptured review, where it stays in view while the diff
 * scrolls: two segments that show either only the changes since the reviewer's last action on an
 * earlier capture, or every change the commit includes (also switched with the u key), and a line
 * saying what that comparison found.
 */
export function ChangesSinceSwitch({
  since,
  approved,
  showingAll,
  delta,
  error,
  onToggle,
}: {
  // The version of the reviewer's last comment, reply or verdict, older than the capture.
  since: number;
  // The reviewer's Approve stands on that version.
  approved: boolean;
  showingAll: boolean;
  // What changed since `since`, once the comparison has loaded.
  delta?: CaptureDelta;
  error?: string;
  onToggle: () => void;
}) {
  const event = approved ? 'your approval' : 'your last review';
  const segment = (selected: boolean) =>
    `flex-1 rounded px-2 py-1 transition-colors ${
      // The file list's selection color (.file-tree-row-selected), outlined, so the chosen
      // segment reads at a glance in either theme.
      selected
        ? 'bg-[color-mix(in_srgb,var(--color-blue-500)_18%,transparent)] font-medium text-github-text-primary shadow-[inset_0_0_0_1px_var(--color-blue-500)]'
        : 'text-github-text-secondary hover:text-github-text-primary'
    }`;
  return (
    <div className="mb-3 text-xs">
      <div
        role="group"
        aria-label="Show changes"
        title="Switch with u"
        className="flex gap-0.5 rounded-md border border-github-border p-0.5"
      >
        <button
          type="button"
          aria-pressed={!showingAll}
          className={segment(!showingAll)}
          onClick={showingAll ? onToggle : undefined}
        >
          New since v{since}
        </button>
        <button
          type="button"
          aria-pressed={showingAll}
          className={segment(showingAll)}
          onClick={showingAll ? undefined : onToggle}
        >
          All changes
        </button>
      </div>
      <p
        role="status"
        aria-label="Changes shown"
        className="mt-1.5 mb-0 text-github-text-secondary"
      >
        {error ? (
          <span className="text-github-danger" title={error}>
            Couldn't compare with v{since}, so every change shows.
          </span>
        ) : showingAll ? (
          'Every change the commit includes'
        ) : (
          `Since ${event}${delta ? `: ${describeDelta(delta)}` : ''}`
        )}
      </p>
    </div>
  );
}

const hunks = (count: number) => `${count} ${count === 1 ? 'hunk' : 'hunks'}`;
const files = (count: number) => `${count} ${count === 1 ? 'file' : 'files'}`;

/** New hunks and the files they are in, then files the capture no longer changes. */
function describeDelta(delta: CaptureDelta): string {
  const newHunks = delta.files.reduce(
    (total, file) => total + file.unchanged.filter((same) => !same).length,
    0,
  );
  const changedFiles = delta.files.filter(
    (file) =>
      !file.headerUnchanged || file.removedHunks > 0 || file.unchanged.some((same) => !same),
  ).length;
  const parts = [
    ...(changedFiles > 0
      ? [`${newHunks > 0 ? hunks(newHunks) : 'changes'} in ${files(changedFiles)}`]
      : []),
    ...(delta.removedPaths.length > 0
      ? [`${files(delta.removedPaths.length)} no longer changed`]
      : []),
  ];
  return parts.length > 0 ? parts.join(' · ') : 'no new changes';
}

/** Above the files: paths the earlier version changed and the current capture does not. */
export function RemovedPathsNotice({ paths, since }: { paths: string[]; since: number }) {
  return (
    <div className="mb-6 rounded-md border border-github-border px-4 py-2 text-xs text-github-text-secondary">
      <div className="mb-1">No longer changed since v{since}:</div>
      <ul className="font-mono">
        {paths.map((path) => (
          <li key={path}>{renderBidiText(path)}</li>
        ))}
      </ul>
    </div>
  );
}
