import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CommentButton } from './CommentButton';

describe('CommentButton', () => {
  // happy-dom applies no media queries, so this checks the touch-screen classes themselves.
  it('is larger on touch screens, for a finger', () => {
    const { container } = render(<CommentButton onMouseDown={() => {}} />);
    const button = container.querySelector('[data-comment-button="true"]')!;

    expect(button.classList).toContain('pointer-coarse:w-9');
    expect(button.classList).toContain('pointer-coarse:h-9');
    expect(button.querySelector('svg')!.classList).toContain('pointer-coarse:w-5');
    expect(button.querySelector('svg')!.classList).toContain('pointer-coarse:h-5');
  });
});
