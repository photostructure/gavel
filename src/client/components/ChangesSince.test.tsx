import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CaptureDelta } from '../../types/diff';

import { ChangesSinceSwitch, RemovedPathsNotice } from './ChangesSince';

describe('ChangesSinceSwitch', () => {
  const props = { since: 2, approved: true, showingAll: false, onToggle: vi.fn() };
  const delta = (files: CaptureDelta['files'], removedPaths: string[] = []): CaptureDelta => ({
    files,
    removedPaths,
  });
  const file = (unchanged: boolean[], removedHunks = 0) => ({
    path: 'a.ts',
    unchanged,
    headerUnchanged: true,
    removedHunks,
    unchangedLines: { old: [], new: [] },
    droppedLines: 0,
  });
  const caption = () => screen.getByRole('status', { name: 'Changes shown' }).textContent;

  it('names the event the hidden changes date from, and counts what is new', () => {
    render(<ChangesSinceSwitch {...props} delta={delta([file([false, true, false])])} />);
    expect(caption()).toBe('Since your approval: 2 hunks in 1 file');
    cleanup();
    render(<ChangesSinceSwitch {...props} approved={false} />);
    expect(caption()).toBe('Since your last review');
  });

  it('counts removed hunks and files the capture no longer changes', () => {
    render(<ChangesSinceSwitch {...props} delta={delta([file([true], 1)], ['gone.md'])} />);
    expect(caption()).toBe('Since your approval: changes in 1 file · 1 file no longer changed');
    cleanup();
    render(<ChangesSinceSwitch {...props} delta={delta([file([true])])} />);
    expect(caption()).toBe('Since your approval: no new changes');
  });

  it('switches with the segment that is not selected', () => {
    const onToggle = vi.fn();
    const { rerender } = render(<ChangesSinceSwitch {...props} onToggle={onToggle} />);
    const group = screen.getByRole('group', { name: 'Show changes' });
    expect(within(group).getByRole('button', { name: 'New since v2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The selected segment does nothing.
    fireEvent.click(within(group).getByRole('button', { name: 'New since v2' }));
    fireEvent.click(within(group).getByRole('button', { name: 'All changes' }));
    rerender(<ChangesSinceSwitch {...props} showingAll onToggle={onToggle} />);
    expect(caption()).toBe('Every change the commit includes');
    fireEvent.click(within(group).getByRole('button', { name: 'New since v2' }));
    expect(onToggle).toHaveBeenCalledTimes(2);
  });

  it('says every change shows when the comparison could not load', () => {
    render(<ChangesSinceSwitch {...props} error="Could not load: HTTP 500" />);
    expect(caption()).toBe("Couldn't compare with v2, so every change shows.");
    expect(screen.getByTitle('Could not load: HTTP 500')).toBeTruthy();
  });
});

describe('removed-change notes', () => {
  it('lists the paths no longer changed', () => {
    render(<RemovedPathsNotice paths={['src/a.ts', 'src/b.ts']} since={2} />);
    expect(screen.getByText('No longer changed since v2:')).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'src/a.ts',
      'src/b.ts',
    ]);
  });
});
