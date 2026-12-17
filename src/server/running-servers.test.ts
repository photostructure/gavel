import { describe, expect, it } from 'vitest';

import type { ReviewApproval } from '../types/conversation.js';
import { createDiffSelection } from '../utils/diffSelection.js';

import { summarizeReviews } from './running-servers.js';

const url = 'http://10.1.1.24:4000';
const tab = (name: string, approval: ReviewApproval = {}, withdrawn = false) => ({
  selection: createDiffSelection('base', '.', undefined, name),
  approval,
  ...(withdrawn ? { withdrawal: { at: '2026-12-16T12:00:00.000Z', reason: 'Superseded.' } } : {}),
});

describe('summarizeReviews', () => {
  it('counts the tabs that need a verdict and names the first, however many there are', () => {
    const tabs = [
      tab('done', { verdict: 'approve' }),
      tab('gone', {}, true),
      tab('rejected', { verdict: 'reject' }),
      ...Array.from({ length: 70 }, (_, index) => tab(`r${index}`)),
    ];
    expect(summarizeReviews(tabs, url, true)).toEqual({
      total: 73,
      needingVerdict: 70,
      next: { name: 'r0', href: `${url}/?review=r0`, status: 'Needs a verdict' },
    });
  });

  // ReviewQueueBar's approvalLabel names the same state on the review's own tab.
  it('counts an approval of an earlier capture as needing a verdict of the current one', () => {
    const recaptured = tab('list', { verdict: 'approve', approvedVersion: 1, captureVersion: 2 });
    expect(summarizeReviews([tab('done', { verdict: 'approve' }), recaptured], url, true)).toEqual({
      total: 2,
      needingVerdict: 1,
      next: { name: 'list', href: `${url}/?review=list`, status: 'Approved v1, needs v2' },
    });
  });

  it('names no review when none needs a verdict, as on a server that takes none', () => {
    expect(summarizeReviews([tab('a'), tab('b')], url, false)).toEqual({
      total: 2,
      needingVerdict: 0,
    });
    expect(summarizeReviews([], url, true)).toEqual({ total: 0, needingVerdict: 0 });
  });
});
