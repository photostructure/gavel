import { describe, expect, it } from 'vitest';

import type { ReviewApproval } from '../types/conversation.js';

import { needsVerdict } from './reviewTabs.js';

const approved: ReviewApproval = { verdict: 'approve' };

const withdrawal = { at: '2026-11-21T12:00:00.000Z', reason: 'Superseded.' };

describe('needsVerdict', () => {
  it('needs one until the review has a verdict or its agent withdraws it', () => {
    expect(needsVerdict({ approval: {} })).toBe(true);
    expect(needsVerdict({ approval: approved })).toBe(false);
    expect(needsVerdict({ approval: { verdict: 'reject' } })).toBe(false);
    expect(needsVerdict({ approval: {}, withdrawal })).toBe(false);
  });

  it('needs one again when the approval is of an earlier capture than the current one', () => {
    const recaptured = { verdict: 'approve', approvedVersion: 1, captureVersion: 2 } as const;
    expect(needsVerdict({ approval: recaptured })).toBe(true);
    expect(needsVerdict({ approval: { ...recaptured, approvedVersion: 2 } })).toBe(false);
    expect(needsVerdict({ approval: recaptured, withdrawal })).toBe(false);
  });
});
