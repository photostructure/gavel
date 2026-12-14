import React, { useState } from 'react';

import { type DiffLine, type ExpandedLine } from '../../types/diff';
import { type DiffSegment } from '../utils/wordLevelDiff';

import { CommentButton } from './CommentButton';
import { DiffCodeLine } from './DiffCodeLine';
import { OpenInEditorButton } from './OpenInEditorButton';
import type { AppearanceSettings } from './SettingsModal';

interface DiffLineRowProps {
  line: DiffLine | ExpandedLine;
  /** The hunk has no old lines, as an added file's does, so its old-number column is empty. */
  oldSideEmpty: boolean;
  lineId?: string;
  isCurrentLine?: boolean;
  selectedLineStyle: string;
  onMouseMove: () => void;
  onCommentButtonMouseDown: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onLineNumberMouseDown: (e: React.MouseEvent<HTMLTableCellElement>) => void;
  onOpenInEditor?: () => void;
  syntaxTheme?: AppearanceSettings['syntaxTheme'];
  onClick?: (e: React.MouseEvent<HTMLTableRowElement>) => void;
  filename?: string;
  diffSegments?: DiffSegment[];
}

const getLineClass = (line: DiffLine | ExpandedLine) => {
  // Expanded lines have a subtle different background
  if ('isExpanded' in line && line.isExpanded) {
    return 'bg-github-bg-tertiary/80';
  }
  switch (line.type) {
    case 'add':
      return 'bg-diff-addition-bg';
    case 'delete':
      return 'bg-diff-deletion-bg';
    default:
      return 'bg-transparent';
  }
};

export const DiffLineRow: React.FC<DiffLineRowProps> = React.memo(
  ({
    line,
    lineId,
    isCurrentLine = false,
    selectedLineStyle,
    onMouseMove,
    onCommentButtonMouseDown,
    onLineNumberMouseDown,
    onOpenInEditor,
    syntaxTheme,
    onClick,
    filename,
    diffSegments,
    oldSideEmpty,
  }) => {
    // Each row keeps its own hover state, so moving the pointer re-renders only the rows it
    // leaves and enters, not every row of a hunk that may hold thousands.
    const [hovered, setHovered] = useState(false);
    const lineNumber = line.newLineNumber || line.oldLineNumber;
    const showLineActions = hovered && lineNumber;

    const highlightClass = isCurrentLine ? 'keyboard-cursor' : '';

    return (
      <tr
        id={lineId}
        data-diff-line-row="true"
        className={`group ${getLineClass(line)} ${selectedLineStyle} ${highlightClass} cursor-pointer`}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onMouseMove={onMouseMove}
        onClick={onClick}
      >
        {/* A phone has room for one line-number column, so this cell keeps its place in the
            table but shrinks to nothing there, and the next cell shows a deleted line's old
            number. A hunk with no old lines shrinks it at every width. Only its text hides:
            the selection bar in global.css is drawn on this cell. */}
        <td
          className={`text-right text-github-text-muted bg-github-bg-secondary border-github-border select-none align-top ${
            oldSideEmpty
              ? 'w-0 min-w-0 max-w-0 px-0'
              : 'w-[var(--line-number-width)] min-w-[var(--line-number-width)] max-w-[var(--line-number-width)] px-2 border-r max-md:w-0 max-md:min-w-0 max-md:max-w-0 max-md:px-0 max-md:border-r-0 md:pointer-coarse:px-1'
          }`}
          onMouseDown={onLineNumberMouseDown}
        >
          <span className="max-md:hidden">{line.oldLineNumber || ''}</span>
        </td>
        {/* No element of a row is positioned except this cell while it holds the line buttons,
            and the overlays in global.css, which position their own cells. WebKit updates every
            positioned element inside the diff scroller on each scroll step, so positioning each
            row, cell, or word made long diffs scroll slowly on an iPad. */}
        <td
          className={`w-[var(--line-number-width)] min-w-[var(--line-number-width)] max-w-[var(--line-number-width)] px-2 text-right text-github-text-muted bg-github-bg-secondary border-r border-github-border select-none align-top overflow-visible compact-line-numbers:px-1 ${showLineActions ? 'relative' : ''}`}
          onMouseDown={onLineNumberMouseDown}
        >
          <span>
            {line.newLineNumber ?? <span className="md:hidden">{line.oldLineNumber}</span>}
          </span>
          {showLineActions && (
            <>
              {onOpenInEditor && <OpenInEditorButton onClick={onOpenInEditor} />}
              <CommentButton onMouseDown={onCommentButtonMouseDown} />
            </>
          )}
        </td>
        <td className="p-0 w-full align-top">
          <DiffCodeLine
            line={line}
            syntaxTheme={syntaxTheme}
            filename={filename}
            diffSegments={diffSegments}
          />
        </td>
      </tr>
    );
  },
);

DiffLineRow.displayName = 'DiffLineRow';
