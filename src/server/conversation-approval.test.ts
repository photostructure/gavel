import { describe, expect, it } from 'vitest';

import type { DiffCommentThread } from '../types/diff.js';

import { Conversation, onRevision } from './conversation.js';

const selection = { baseCommitish: 'HEAD', targetCommitish: '.', reviewName: 'review' };
const time = '2026-11-03T00:00:00Z';
const thread: DiffCommentThread = {
  id: 'thread',
  scope: 'review',
  createdAt: time,
  updatedAt: time,
  messages: [
    {
      id: 'fix',
      origin: 'user',
      intent: 'change',
      body: 'Fix the bug',
      createdAt: time,
      updatedAt: time,
    },
    {
      id: 'question',
      origin: 'user',
      intent: 'question',
      body: 'Why this approach?',
      createdAt: time,
      updatedAt: time,
    },
  ],
};
const capture = {
  name: 'review',
  version: 1,
  patchDigest: 'a'.repeat(64),
  baseCommit: 'b'.repeat(40),
  repositoryId: 'repo',
};

function setup() {
  const conversation = new Conversation();
  conversation.setCapture(selection, capture);
  conversation.update(selection, [], [thread], 'user');
  const review = conversation.snapshot().reviews[0];
  if (!review) throw new Error('Missing fixture review');
  return { conversation, reviewId: review.id };
}

describe('approval', () => {
  const resolved = { ...thread, resolution: { resolved: true, updatedAt: time } };

  it('is ready to commit as soon as the reviewer chooses it', () => {
    const { conversation } = setup();
    const approval = conversation.setVerdict(selection, 'approve');
    expect(approval).toMatchObject({ verdict: 'approve', captureVersion: 1 });
    expect(approval).not.toHaveProperty('approved');
    expect(approval).not.toHaveProperty('conditions');
    expect(approval).not.toHaveProperty('baselineCapture');
  });

  it('does not change when comments are added, edited, resolved, or reopened', () => {
    const { conversation } = setup();
    const approval = conversation.setVerdict(selection, 'approve');
    const edited = structuredClone(thread);
    edited.messages[0]!.body = 'Actually, fix this other bug';
    conversation.update(selection, [thread], [edited], 'user');
    conversation.update(selection, [edited], [resolved], 'user');
    conversation.update(selection, [resolved], [thread], 'user');
    expect(conversation.getApproval(selection)).toEqual(approval);
  });

  it('records the capture version the reviewer approved', () => {
    const { conversation } = setup();
    expect(conversation.setVerdict(selection, 'approve')).toMatchObject({ approvedVersion: 1 });
    // A review without a capture has no versions to name.
    expect(new Conversation().setVerdict(selection, 'approve')).not.toHaveProperty(
      'approvedVersion',
    );
  });

  it('follows the capture and summary as the agent revises them', () => {
    const { conversation } = setup();
    conversation.setVerdict(selection, 'approve');
    conversation.setCapture(selection, { ...capture, version: 2, patchDigest: 'c'.repeat(64) });
    conversation.setSummary(selection, {
      commitMessage: 'revised message',
      rationale: '',
      version: 3,
    });
    expect(conversation.getApproval(selection)).toMatchObject({
      verdict: 'approve',
      captureVersion: 2,
      patchDigest: 'c'.repeat(64),
      summaryVersion: 3,
      // The reviewer approved version 1; the follow does not claim they saw version 2.
      approvedVersion: 1,
    });
  });

  it('re-approves a followed approval at the current capture version', () => {
    const events: unknown[] = [];
    const conversation = new Conversation((event) => events.push(event));
    conversation.setCapture(selection, capture);
    conversation.setVerdict(selection, 'approve');
    conversation.setCapture(selection, { ...capture, version: 2, patchDigest: 'c'.repeat(64) });
    const before = events.length;
    expect(conversation.setVerdict(selection, 'approve')).toMatchObject({
      verdict: 'approve',
      captureVersion: 2,
      approvedVersion: 2,
    });
    expect(events.slice(before)).toEqual([
      expect.objectContaining({
        type: 'review.approval',
        origin: 'user',
        approval: expect.objectContaining({ approvedVersion: 2 }),
      }),
    ]);
    conversation.setVerdict(selection, 'approve');
    expect(events).toHaveLength(before + 1);
  });

  it('ends when the reviewer clears or replaces it', () => {
    const { conversation } = setup();
    conversation.setVerdict(selection, 'approve');
    expect(conversation.clearVerdict(selection)).not.toHaveProperty('approvedVersion');
    expect(conversation.getApproval(selection).verdict).toBeUndefined();
    conversation.setVerdict(selection, 'approve');
    const rejected = conversation.setVerdict(selection, 'reject');
    expect(rejected).toMatchObject({ verdict: 'reject' });
    expect(rejected).not.toHaveProperty('approvedVersion');
  });
});

describe('reviewed version', () => {
  const v2 = { ...capture, version: 2, patchDigest: 'c'.repeat(64) };
  const v3 = { ...capture, version: 3, patchDigest: 'd'.repeat(64) };
  const reply = (base: DiffCommentThread, id: string, origin: 'user' | 'agent') => ({
    ...base,
    messages: [
      ...base.messages,
      { id, origin, body: `Reply ${id}`, createdAt: time, updatedAt: time },
    ],
  });

  it('is the capture version of the latest comment or reply from the reviewer', () => {
    const { conversation } = setup();
    expect(conversation.getReviewedVersion(selection)).toBe(1);
    conversation.setCapture(selection, v2);
    expect(conversation.getReviewedVersion(selection)).toBe(1);
    conversation.update(selection, [thread], [reply(thread, 'later', 'user')], 'user');
    expect(conversation.getReviewedVersion(selection)).toBe(2);
  });

  it('ignores edits and agent comments, and counts setting or clearing a verdict', () => {
    const { conversation } = setup();
    conversation.setCapture(selection, v2);
    const edited = structuredClone(thread);
    edited.messages[0]!.body = 'Edited after the recapture';
    conversation.update(selection, [thread], [edited], 'user');
    conversation.update(selection, [edited], [reply(edited, 'agent-reply', 'agent')], 'agent');
    expect(conversation.getReviewedVersion(selection)).toBe(1);
    conversation.setVerdict(selection, 'approve');
    expect(conversation.getReviewedVersion(selection)).toBe(2);
    conversation.setCapture(selection, v3);
    conversation.clearVerdict(selection);
    expect(conversation.getReviewedVersion(selection)).toBe(3);
  });

  it('is saved and restored with the review', () => {
    const { conversation, reviewId } = setup();
    conversation.setCapture(selection, v2);
    conversation.setVerdict(selection, 'reject');
    const saved = conversation.exportReview(reviewId);
    expect(saved.reviewedVersion).toBe(2);
    expect(new Conversation(undefined, 256, () => saved).getReviewedVersion(selection)).toBe(2);
  });
});

describe('reject verdict', () => {
  it('records reject against the displayed capture and emits it as an approval event', () => {
    const events: unknown[] = [];
    const conversation = new Conversation((event) => events.push(event));
    conversation.setCapture(selection, capture);
    const verdict = conversation.setVerdict(selection, 'reject');
    expect(verdict).toMatchObject({
      verdict: 'reject',
      captureVersion: 1,
      patchDigest: capture.patchDigest,
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'review.approval',
        origin: 'user',
        approval: expect.objectContaining({ verdict: 'reject' }),
      }),
    );
    expect(events.at(-1)).not.toHaveProperty('approved');
  });

  it('stays when the reviewer adds comments', () => {
    const { conversation } = setup();
    conversation.setVerdict(selection, 'reject');
    const reply = structuredClone(thread);
    reply.messages.push({
      id: 'more',
      origin: 'user',
      body: 'Also rename this',
      createdAt: time,
      updatedAt: time,
    });
    conversation.update(selection, [thread], [reply], 'user');
    expect(conversation.getApproval(selection).verdict).toBe('reject');
  });

  it('stays when the agent recaptures or the summary changes, since only the reviewer ends it', () => {
    const { conversation } = setup();
    const rejected = conversation.setVerdict(selection, 'reject');
    conversation.setCapture(selection, { ...capture, version: 2, patchDigest: 'c'.repeat(64) });
    conversation.setSummary(selection, {
      commitMessage: 'revised message',
      rationale: '',
      version: 1,
    });
    expect(conversation.getApproval(selection)).toEqual(rejected);
  });

  it('replaces an approval, and an approval replaces it', () => {
    const { conversation } = setup();
    conversation.setVerdict(selection, 'reject');
    expect(conversation.setVerdict(selection, 'approve')).toMatchObject({ verdict: 'approve' });
    expect(conversation.setVerdict(selection, 'reject')).toMatchObject({ verdict: 'reject' });
  });

  it('ends when the reviewer clears it', () => {
    const { conversation } = setup();
    conversation.setVerdict(selection, 'reject');
    conversation.clearVerdict(selection);
    expect(conversation.getApproval(selection).verdict).toBeUndefined();
  });
});

// A recapture or a proposal edit: approve follows the agent's revision, and a rejection stays until
// the reviewer clears it.
describe('onRevision', () => {
  it.each([
    ['approve', 'follow'],
    ['reject', 'keep'],
    [undefined, 'keep'],
  ] as const)('%s → %s', (verdict, outcome) => {
    expect(onRevision(verdict)).toBe(outcome);
  });
});
