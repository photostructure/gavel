import { act, render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { HotkeysProvider, useHotkeys } from 'react-hotkeys-hook';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import type { CommentThread } from '../../types/diff';

import { CommentsListModal } from './CommentsListModal';

vi.mock('react-hotkeys-hook', () => ({
  useHotkeys: vi.fn(),
  useHotkeysContext: vi.fn(() => ({
    enableScope: vi.fn(),
    disableScope: vi.fn(),
  })),
  HotkeysProvider: ({ children }: { children: React.ReactNode }) => children,
}));

const mockThreads: CommentThread[] = [
  {
    id: 'thread-1',
    file: 'src/file1.ts',
    line: 10,
    side: 'new',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    codeContent: 'const value = 1;',
    messages: [
      {
        id: 'thread-1',
        body: 'First root comment',
        author: 'User',
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
      },
      {
        id: 'reply-1',
        body: 'First reply',
        author: 'Reviewer',
        createdAt: '2024-01-01T00:01:00Z',
        updatedAt: '2024-01-01T00:01:00Z',
      },
    ],
  },
  {
    id: 'thread-2',
    file: 'src/file2.ts',
    line: [20, 25],
    side: 'new',
    createdAt: '2024-01-01T00:02:00Z',
    updatedAt: '2024-01-01T00:02:00Z',
    messages: [
      {
        id: 'thread-2',
        body: 'Second root comment',
        author: 'User',
        createdAt: '2024-01-01T00:02:00Z',
        updatedAt: '2024-01-01T00:02:00Z',
      },
    ],
  },
];

const mockToggleThreadResolved = vi.fn();
const mockGenerateThreadPrompt = vi.fn().mockReturnValue('thread prompt');
const mockReplyToThread = vi.fn().mockResolvedValue(undefined);
const mockRemoveMessage = vi.fn();
const mockUpdateMessage = vi.fn();

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <HotkeysProvider initiallyActiveScopes={['global']}>{children}</HotkeysProvider>
);

describe('CommentsListModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a general comment and filters resolved conversations without navigating', async () => {
    const user = userEvent.setup();
    const onAddGeneralComment = vi.fn();
    const onNavigate = vi.fn();
    const onClose = vi.fn();
    const general: CommentThread = {
      id: 'general',
      scope: 'review',
      createdAt: '2024-01-01',
      updatedAt: '2024-01-02',
      resolution: { resolved: true, updatedAt: '2024-01-02' },
      messages: [
        {
          id: 'general-msg',
          body: 'Review-wide question',
          intent: 'question',
          author: 'User',
          createdAt: '2024-01-01',
          updatedAt: '2024-01-01',
        },
      ],
    };
    render(
      <CommentsListModal
        isOpen
        onClose={onClose}
        onNavigate={onNavigate}
        comments={[...mockThreads, general]}
        onToggleThreadResolved={mockToggleThreadResolved}
        onRemoveThread={vi.fn()}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
        onAddGeneralComment={onAddGeneralComment}
      />,
      { wrapper },
    );
    await user.type(
      screen.getByPlaceholderText('Comment or ask about this review…'),
      'How does this work?',
    );
    const composer = within(
      screen.getByPlaceholderText('Comment or ask about this review…').closest('form')!,
    );
    await user.click(composer.getByRole('button', { name: 'Send' }));
    expect(onAddGeneralComment).toHaveBeenCalledWith('How does this work?');
    await user.click(screen.getByRole('radio', { name: 'Resolved' }));
    expect(screen.queryByText('First root comment')).not.toBeInTheDocument();
    await user.click(screen.getByText('Review conversation'));
    expect(onNavigate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(mockToggleThreadResolved).toHaveBeenCalledWith('general');
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: 'Open' }));
    expect(screen.getByText('First root comment')).toBeInTheDocument();
    expect(screen.queryByText('Review conversation')).not.toBeInTheDocument();
  });

  it('does not render when closed', () => {
    const { container } = render(
      <CommentsListModal
        isOpen={false}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders thread content when open', () => {
    render(
      <CommentsListModal
        isOpen={true}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    expect(screen.getByText('Conversation')).toBeInTheDocument();
    expect(screen.getByText('First root comment')).toBeInTheDocument();
    expect(screen.getByText('First reply')).toBeInTheDocument();
    expect(screen.getByText('Second root comment')).toBeInTheDocument();
    expect(screen.getByText('src/file1.ts:10')).toBeInTheDocument();
    expect(screen.getByText('src/file2.ts:20-25')).toBeInTheDocument();
  });

  it("rounds the selected thread's ring as its card is rounded", () => {
    render(
      <CommentsListModal
        isOpen={true}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    // A smaller radius on the ring than on the card leaves a gap at each corner.
    const ring = screen.getByRole('dialog').querySelector('.ring-blue-500');
    const card = ring?.querySelector('[data-comment-thread-id]');
    const radius = (element: Element | null | undefined) =>
      Array.from(element?.classList ?? []).filter((name) => /^rounded(-|$)/.test(name));
    expect(radius(card)).toEqual(['rounded-md']);
    expect(radius(ring)).toEqual(radius(card));
  });

  it('heads the panel with its title, then actions, then filters, outside the scrolling threads', () => {
    render(
      <CommentsListModal
        isOpen
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
        headerActions={<button type="button">Copy All Prompt</button>}
      />,
      { wrapper },
    );
    const title = screen.getByRole('heading', { name: 'Conversation' });
    const action = screen.getByRole('button', { name: 'Copy All Prompt' });
    const filter = screen.getByRole('radiogroup', { name: 'Conversation filter' });
    expect(title.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(action.compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filter.closest('.overflow-y-auto')).toBeNull();
  });

  it("shows each comment's author", () => {
    render(
      <CommentsListModal
        isOpen={true}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    expect(screen.getAllByRole('img', { name: 'User' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: 'Reviewer' })).toBeInTheDocument();
  });

  it('navigates when clicking a thread', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn(() => true);

    render(
      <CommentsListModal
        isOpen={true}
        onClose={onClose}
        onNavigate={onNavigate}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    fireEvent.click(screen.getByText('First root comment'));

    expect(onNavigate).toHaveBeenCalledWith(mockThreads[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it("shows an outdated thread's saved code when a click cannot reach its line", () => {
    const onClose = vi.fn();
    // An unnamed review keeps no earlier captures, only the code saved with the comment.
    const outdated: CommentThread = {
      id: 'outdated',
      file: 'src/file1.ts',
      line: [10, 11],
      side: 'new',
      isOutdated: true,
      codeContent: 'const value = 1;\nconst other = 2;',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
      messages: mockThreads[0]!.messages,
    };

    render(
      <CommentsListModal
        isOpen={true}
        onClose={onClose}
        onNavigate={() => false}
        comments={[outdated]}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );
    expect(screen.queryByRole('figure')).toBeNull();

    fireEvent.click(screen.getByText('First root comment'));

    expect(onClose).not.toHaveBeenCalled();
    const excerpt = screen.getByRole('figure', { name: 'When commented, lines 10–11' });
    expect(excerpt).toHaveTextContent('10const value = 1;11const other = 2;');
  });

  it('keeps the modal open when the click finishes a text selection inside a thread', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn(() => true);

    render(
      <CommentsListModal
        isOpen={true}
        onClose={onClose}
        onNavigate={onNavigate}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onRemoveThread={vi.fn()}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    const commentText = screen.getByText('First root comment');
    const range = document.createRange();
    range.selectNodeContents(commentText);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    expect(selection.toString()).toBe('First root comment');

    fireEvent.click(commentText);

    expect(onNavigate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    selection.removeAllRanges();
    fireEvent.click(commentText);

    expect(onNavigate).toHaveBeenCalledWith(mockThreads[0]);
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the modal open when clicking inside a reply box', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onNavigate = vi.fn();

    render(
      <CommentsListModal
        isOpen={true}
        onClose={onClose}
        onNavigate={onNavigate}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    const reply = screen.getAllByPlaceholderText('Write a reply...')[0]!;
    await user.click(reply);
    await user.type(reply, 'Still here');

    expect(reply).toHaveValue('Still here');
    expect(onNavigate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('toggles a thread from its filename without closing or navigating', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    render(
      <CommentsListModal
        isOpen
        onClose={onClose}
        onNavigate={onNavigate}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    const heading = screen.getByText(`${mockThreads[0]!.file}:${mockThreads[0]!.line}`);
    const disclosure = within(heading.closest<HTMLElement>('[data-comment-thread-id]')!).getByRole(
      'button',
      { name: 'Collapse thread' },
    );
    await user.click(heading);
    expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    await user.click(heading);
    expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    expect(onNavigate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  // Escape in a panel form that holds text closes the panel; an unchanged edit has
  // nothing to keep, so the panel just closes.
  it('closes the modal without navigating on Escape in an unchanged edit', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onNavigate = vi.fn();

    render(
      <CommentsListModal
        isOpen={true}
        onClose={onClose}
        onNavigate={onNavigate}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    await user.click(screen.getAllByRole('button', { name: 'Thread actions' })[0]!);
    await user.click(screen.getByRole('menuitem', { name: 'Edit comment' }));
    await user.keyboard('{Escape}');

    expect(onNavigate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('resolves with one inline confirmation from the resolve button', async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.fn(() => false);
    vi.stubGlobal('confirm', confirmSpy);

    render(
      <CommentsListModal
        isOpen={true}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        comments={mockThreads}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    await user.click(screen.getAllByTitle('Resolve thread')[0]!);

    expect(mockToggleThreadResolved).toHaveBeenCalledWith('thread-1');
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('shows empty state when there are no threads', () => {
    render(
      <CommentsListModal
        isOpen={true}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
        comments={[]}
        onToggleThreadResolved={mockToggleThreadResolved}
        onGenerateThreadPrompt={mockGenerateThreadPrompt}
        onReplyToThread={mockReplyToThread}
        onRemoveMessage={mockRemoveMessage}
        onUpdateMessage={mockUpdateMessage}
      />,
      { wrapper },
    );

    expect(screen.getByText('No comments yet')).toBeInTheDocument();
  });

  it('keeps its scroll position while it slides out', () => {
    const scrollIntoView = vi.fn();
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(scrollIntoView);
    const props = {
      onClose: vi.fn(),
      onNavigate: vi.fn(),
      comments: mockThreads,
      onToggleThreadResolved: mockToggleThreadResolved,
      onRemoveThread: vi.fn(),
      onGenerateThreadPrompt: mockGenerateThreadPrompt,
      onReplyToThread: mockReplyToThread,
      onRemoveMessage: mockRemoveMessage,
      onUpdateMessage: mockUpdateMessage,
    };
    const { rerender } = render(<CommentsListModal isOpen {...props} />, { wrapper });
    const next = vi
      .mocked(useHotkeys)
      .mock.calls.filter(([keys]) => keys === 'j, down')
      .at(-1)?.[1] as () => void;
    act(() => next());
    scrollIntoView.mockClear();
    rerender(<CommentsListModal isOpen={false} {...props} />);
    expect(document.getElementById('conversation-panel')).not.toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
