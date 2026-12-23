import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CommentForm } from './CommentForm';

describe('CommentForm', () => {
  // The new-comment box renders inside the font-mono diff table, like the thread cards.
  it('sets the sans-serif font on the new-comment box', () => {
    const { container } = render(
      <div className="font-mono">
        <CommentForm onSubmit={vi.fn()} onCancel={vi.fn()} />
      </div>,
    );
    expect(container.querySelector('form')).toHaveClass('font-sans');
  });

  it('dismisses an empty form on reset', () => {
    const onCancel = vi.fn();
    const { container } = render(<CommentForm onSubmit={vi.fn()} onCancel={onCancel} />);
    fireEvent.reset(container.querySelector('form')!);
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('discards a partial draft with Cancel without submitting it', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(<CommentForm onSubmit={onSubmit} onCancel={onCancel} />);
    await user.type(screen.getByRole('textbox'), 'Half a thought');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledExactlyOnceWith('');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('tabs from the textarea to Send before Cancel', async () => {
    const user = userEvent.setup();
    render(<CommentForm onSubmit={vi.fn()} onCancel={vi.fn()} />);
    await user.type(screen.getByRole('textbox'), 'Draft');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Send' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  // Pressing Send blurs the textarea. If that shrinks it, Send moves up before the mouse button is
  // released, and the browser sends the click to the form instead of Send. happy-dom does no
  // layout, so this checks the classes that set the height.
  it('keeps the textarea the same height with and without focus', () => {
    render(<CommentForm onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('textbox').className).not.toMatch(/focus:(min-h|max-h|h|p[ytb]?)-/);
  });
});
