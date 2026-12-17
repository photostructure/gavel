import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HotkeysProvider } from 'react-hotkeys-hook';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DiffCommentThread, DiffResponse } from '../types/diff';
import type { NamedReviewMetadata } from '../types/review';

import App from './App';
import { MockWebSocket } from './utils/liveConnection.testing';

// Records each element the app scrolls into view and how, then scrolls as usual.
const scrolled = vi.hoisted(() => [] as string[]);
const behaviors = vi.hoisted(() => [] as (ScrollBehavior | undefined)[]);
vi.mock('./hooks/keyboardNavigation/scrollUtils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./hooks/keyboardNavigation/scrollUtils')>();
  return {
    ...actual,
    createScrollToElement: () => {
      const scroll = actual.createScrollToElement();
      return (target: string | HTMLElement, behavior?: ScrollBehavior) => {
        scrolled.push(typeof target === 'string' ? target : target.id);
        behaviors.push(behavior);
        scroll(target, behavior);
      };
    },
  };
});

vi.mock('./hooks/useFileWatch', () => ({
  useFileWatch: (onReload?: () => Promise<void>) => ({
    shouldReload: false,
    isConnected: true,
    error: null,
    reload: onReload,
    watchState: { isWatchEnabled: false, isReloading: false, lastChangeType: null },
  }),
}));

const capture = (name: string): NamedReviewMetadata => ({
  name,
  version: 1,
  patchDigest: 'a'.repeat(64),
  baseCommit: 'base-one',
  repositoryId: 'repository-one',
});

const thread = (
  id: string,
  side: 'old' | 'new',
  body: string,
  reviewName = 'task-a',
): DiffCommentThread => ({
  id,
  filePath: 'file.txt',
  position: { side, line: 2 },
  capture: { version: 1, patchDigest: capture(reviewName).patchDigest },
  createdAt: '2026-11-10T00:00:00Z',
  updatedAt: '2026-11-10T00:00:00Z',
  messages: [
    {
      id,
      body,
      author: 'Agent',
      origin: 'agent',
      createdAt: '2026-11-10T00:00:00Z',
      updatedAt: '2026-11-10T00:00:00Z',
    },
  ],
});

const tourStart = thread(
  'tour-1',
  'new',
  [
    'Start here.',
    '[next](#thread=tour-2)',
    '[gone](#thread=nope)',
    '[far](#file=file.txt&line=40)',
    '[other review](?review=task-b#file=file.txt&line=2)',
  ].join(' '),
);
const tourNext = thread('tour-2', 'old', 'The old line. [back to start](#thread=tour-1)');
// Left on an earlier capture: its line 40 now names unrelated code outside the hunk.
const outdated: DiffCommentThread = {
  id: 'outdated',
  filePath: 'file.txt',
  position: { side: 'new', line: 40 },
  capture: { version: 0, patchDigest: 'b'.repeat(64) },
  createdAt: '2026-11-10T00:00:00Z',
  updatedAt: '2026-11-10T00:00:00Z',
  messages: thread('outdated', 'new', 'Written against version 0.').messages,
};

function fixture({ contextUnavailable = false, blobMissing = false, withOutdated = false } = {}) {
  vi.mocked(fetch).mockImplementation(async (input) => {
    const url = new URL(String(input), window.location.origin);
    const reviewName = url.searchParams.get('review') ?? 'task-a';
    let payload: unknown = {};
    if (url.pathname === '/api/blob/file.txt' && blobMissing) {
      return new Response(JSON.stringify({ error: 'File not found' }), { status: 404 });
    }
    if (url.pathname === '/api/blob/file.txt') {
      // The captured file: 45 lines, with the hunk's line 2.
      const side = url.searchParams.get('side');
      const lines = Array.from({ length: 45 }, (_, index) => `line ${index + 1}`);
      lines[1] = `${side} ${reviewName}`;
      // Version 0, the outdated thread's capture, had other code on line 40.
      if (url.searchParams.get('version') === '0') lines[39] = 'line 40 as written';
      return new Response(`${lines.join('\n')}\n`);
    }
    if (url.pathname === '/api/diff') {
      payload = {
        capture: capture(reviewName),
        repositoryId: 'repository-one',
        commit: `Review: ${reviewName}`,
        baseCommitish: 'base-one',
        targetCommitish: '.',
        requestedBaseCommitish: 'base-one',
        requestedTargetCommitish: '.',
        files: [
          {
            path: 'file.txt',
            status: 'modified',
            additions: 1,
            deletions: 1,
            ...(contextUnavailable ? { contextUnavailable } : {}),
            chunks: [
              {
                header: '@@ -2 +2 @@',
                oldStart: 2,
                oldLines: 1,
                newStart: 2,
                newLines: 1,
                lines: [
                  { type: 'delete', content: `old ${reviewName}`, oldLineNumber: 2 },
                  { type: 'add', content: `new ${reviewName}`, newLineNumber: 2 },
                ],
              },
            ],
          },
        ],
      } satisfies DiffResponse;
    } else if (url.pathname === '/api/revisions') {
      payload = { specialOptions: [], branches: [], commits: [] };
    } else if (url.pathname === '/api/comments') {
      payload = {
        version: 1,
        cursor: 'test:1',
        threads:
          reviewName === 'task-a' ? [tourStart, tourNext, ...(withOutdated ? [outdated] : [])] : [],
      };
    } else if (url.pathname === '/api/review-summary') {
      payload = {
        version: 1,
        commitMessage: '',
        rationale: 'Start the tour at [tour 2](#thread=tour-2).',
      };
    } else if (url.pathname === '/api/approval') {
      payload = { captureVersion: 1, patchDigest: capture(reviewName).patchDigest };
    } else if (url.pathname === '/api/conversation/snapshot') {
      payload = {
        cursor: 'stream:1',
        reviews: ['task-a', 'task-b'].map((name) => ({
          id: `review-${name}`,
          selection: { baseCommitish: 'base-one', targetCommitish: '.', reviewName: name },
          threads: [],
          summary: { commitMessage: '', rationale: '', version: 1 },
          approval: {},
          capture: capture(name),
        })),
      };
    }
    return new Response(JSON.stringify(payload));
  });
}

const renderApp = () =>
  render(
    <HotkeysProvider initiallyActiveScopes={['navigation']}>
      <App />
    </HotkeysProvider>,
  );

// Side by side, the cursor marks the line-number and code cells of one side.
const cursorText = () =>
  Array.from(document.querySelectorAll('.keyboard-cursor'), (cell) => cell.textContent).join(' ');
const notice = () => screen.getByRole('status', { name: 'Link not followed' });
// The diff's rows are table cells; the Conversation panel's excerpt is not.
const diffShowsLine40 = () =>
  Array.from(document.querySelectorAll('td')).some((cell) => cell.textContent?.includes('line 40'));
const blobRequests = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([input]) => String(input))
    .filter((url) => url.startsWith('/api/blob/'));
/** A file loads its length once it scrolls into view, which happy-dom never reports. */
const reportEveryFileVisible = () => {
  const original = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = class {
    constructor(private readonly callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.callback(
        [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
  return () => {
    globalThis.IntersectionObserver = original;
  };
};

describe('links in comments', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/?review=task-a');
    vi.mocked(fetch).mockReset();
    vi.stubGlobal('WebSocket', MockWebSocket);
    fixture();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('jumps to another comment without adding a history entry', async () => {
    renderApp();
    scrolled.length = 0;
    behaviors.length = 0;
    const entries = window.history.length;
    fireEvent.click(await screen.findByRole('link', { name: 'next' }));
    await waitFor(() => expect(cursorText()).toContain('old task-a'));
    expect(window.location.hash).toBe('#thread=tour-2');
    // One animated scroll, to the comment card: a scroll to its line first would still be
    // moving when the card's position was measured.
    await waitFor(() => expect(scrolled).toEqual(['comment-thread-tour-2']));
    expect(behaviors).toEqual(['smooth']);
    // A brief ring shows which comment the link led to.
    expect(document.getElementById('comment-thread-tour-2')).toHaveClass('comment-link-glow');
    expect(window.history.length).toBe(entries);
  });

  // Opens Conversation and clicks tour-2 there; it lands as a link to tour-2 does: one scroll,
  // to the card, and the ring on the card in the diff, not on the panel's copy.
  const expectPanelClickRingsTour2 = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Conversation' }));
    const panel = await screen.findByRole('dialog');
    scrolled.length = 0;
    fireEvent.click(within(panel).getByText('The old line.', { exact: false }));
    await waitFor(() => expect(cursorText()).toContain('old task-a'));
    await waitFor(() => expect(scrolled).toEqual(['comment-thread-tour-2']));
    const diffCards = Array.from(document.querySelectorAll('#comment-thread-tour-2')).filter(
      (card) => !card.closest('[role="dialog"]'),
    );
    expect(diffCards).toHaveLength(1);
    expect(diffCards[0]).toHaveClass('comment-link-glow');
  };

  it('rings the comment a Conversation panel click leads to', async () => {
    renderApp();
    await expectPanelClickRingsTour2();
  });

  it('opens a Viewed file to ring the comment a Conversation panel click leads to', async () => {
    renderApp();
    const markViewed = await screen.findByRole('button', { name: 'Viewed' });
    await waitFor(() => expect(markViewed).toBeEnabled());
    fireEvent.click(markViewed);
    // Viewed collapses the file, and its comment card with it.
    await waitFor(() => expect(document.getElementById('comment-thread-tour-2')).toBeNull());
    await expectPanelClickRingsTour2();
  });

  it("opens a line outside a named review's hunks from its capture", async () => {
    const restore = reportEveryFileVisible();
    try {
      renderApp();
      fireEvent.click(await screen.findByRole('link', { name: 'far' }));
      await waitFor(() => expect(cursorText()).toContain('line 40'));
    } finally {
      restore();
    }
    // Context and whole-file syntax tokens each read both sides once.
    expect(blobRequests().sort()).toEqual([
      '/api/blob/file.txt?review=task-a&version=1&side=new',
      '/api/blob/file.txt?review=task-a&version=1&side=new',
      '/api/blob/file.txt?review=task-a&version=1&side=old',
      '/api/blob/file.txt?review=task-a&version=1&side=old',
    ]);
  });

  it("shows a named review's gaps as labels once its file cannot load, without retrying", async () => {
    fixture({ blobMissing: true });
    const restore = reportEveryFileVisible();
    try {
      renderApp();
      fireEvent.click(await screen.findByRole('link', { name: 'far' }));
      await waitFor(() => expect(screen.getByText('1 line outside this patch')).toBeVisible());
      await new Promise((resolve) => setTimeout(resolve, 100));
    } finally {
      restore();
    }
    // Context stops at the old side's failure; whole-file syntax tokens read each side once.
    expect(blobRequests().sort()).toEqual([
      '/api/blob/file.txt?review=task-a&version=1&side=new',
      '/api/blob/file.txt?review=task-a&version=1&side=old',
      '/api/blob/file.txt?review=task-a&version=1&side=old',
    ]);
    expect(screen.queryByRole('button', { name: /hidden lines|Expand all lines/ })).toBeNull();
  });

  it('says why it cannot follow a link', async () => {
    fixture({ contextUnavailable: true });
    renderApp();
    fireEvent.click(await screen.findByRole('link', { name: 'gone' }));
    expect(notice()).toHaveTextContent('No comment "nope" in this review.');
    // In the header's toast stack with the other toasts, not at the bottom of the window.
    expect(notice().closest('[data-toast-stack]')).not.toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'far' }));
    // This capture's patch names no old blob, so it cannot show lines outside its hunks.
    await waitFor(() =>
      expect(notice()).toHaveTextContent('Line 40 of "file.txt" is not in this diff.'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(notice()).toBeEmptyDOMElement();
  });

  it('closes the toast on Escape, unless Escape is closing the Conversation panel', async () => {
    fixture({ contextUnavailable: true });
    renderApp();
    fireEvent.click(await screen.findByRole('link', { name: 'gone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Conversation' }));
    await screen.findByRole('dialog', { name: /Conversation/ });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Conversation/ })).toBeNull());
    expect(notice()).toHaveTextContent('No comment "nope" in this review.');
    await userEvent.keyboard('{Escape}');
    expect(notice()).toBeEmptyDOMElement();
  });

  it('opens another named review at the linked line without adding a history entry', async () => {
    renderApp();
    const entries = window.history.length;
    fireEvent.click(await screen.findByRole('link', { name: 'other review' }));
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Named review capture' })).toHaveTextContent(
        'task-b',
      ),
    );
    await waitFor(() => expect(cursorText()).toContain('new task-b'));
    expect(new URLSearchParams(window.location.search).get('review')).toBe('task-b');
    expect(window.location.hash).toBe('#file=file.txt&line=2');
    expect(window.history.length).toBe(entries);
  });

  it('follows a link in the change summary', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('link', { name: 'tour 2' }));
    await waitFor(() => expect(cursorText()).toContain('old task-a'));
  });

  // An outdated thread's line number names whatever code has it now, so reaching the thread
  // opens no hidden context to show it there; its card shows the lines it was written on.
  it('focuses an outdated thread in Conversation, with the lines it was written on', async () => {
    fixture({ withOutdated: true });
    window.history.replaceState(null, '', '/?review=task-a#thread=outdated');
    const restore = reportEveryFileVisible();
    try {
      renderApp();
      const panel = await screen.findByRole('dialog', { name: /Conversation/ });
      expect(within(panel).getByText('Written against version 0.')).toBeVisible();
      expect(
        await within(panel).findByRole('figure', { name: 'Version 0, lines 38–42' }),
      ).toHaveTextContent('line 40 as written');
      await new Promise((resolve) => setTimeout(resolve, 200));
    } finally {
      restore();
    }
    expect(diffShowsLine40()).toBe(false);
  });

  it('shows the lines an outdated thread was written on when Conversation leads to it', async () => {
    fixture({ withOutdated: true });
    const restore = reportEveryFileVisible();
    try {
      renderApp();
      fireEvent.click(await screen.findByRole('button', { name: 'Conversation' }));
      const panel = await screen.findByRole('dialog');
      fireEvent.click(within(panel).getByText('Written against version 0.'));
      expect(
        await within(screen.getByRole('dialog')).findByRole('figure', {
          name: 'Version 0, lines 38–42',
        }),
      ).toHaveTextContent('line 40 as written');
      await new Promise((resolve) => setTimeout(resolve, 200));
    } finally {
      restore();
    }
    expect(diffShowsLine40()).toBe(false);
  });

  it('opens the place a pasted URL names', async () => {
    window.history.replaceState(null, '', '/?review=task-a#thread=tour-2');
    renderApp();
    await waitFor(() => expect(cursorText()).toContain('old task-a'));
  });
});
