import type { DiffSelection } from '../../types/diff';
import { createDiffSelection } from '../../utils/diffSelection';

import { withoutLinkPlace } from './commentLinks';

export type ReviewSelection = DiffSelection & { retained?: true };

export function readReviewLocation(): ReviewSelection | null {
  const params = new URLSearchParams(window.location.search);
  const reviewName = params.get('review');
  if (reviewName !== null) {
    // Keep explicit names, including malformed ones, for the server to validate.
    // Falling back would show an unrelated review instead of an error.
    return { baseCommitish: '', targetCommitish: '', reviewName };
  }
  const base = params.get('base');
  const target = params.get('target');
  const mode = params.get('baseMode');
  if (base === null || !target || (mode !== null && mode !== 'direct' && mode !== 'merge-base')) {
    return null;
  }
  return {
    ...createDiffSelection(base, target, mode === 'merge-base' ? mode : undefined),
    ...(params.get('retainedReview') === '1' ? { retained: true as const } : {}),
  };
}

// Navigating within the page replaces the current history entry and never adds one, so a script
// can still close the tab: Chrome honours window.close() in a tab that no script opened only
// while its history holds a single entry. Unrelated history state is kept.

/** Sets the URL fragment (a comment link's place). */
export function writeLocationHash(hash: string): void {
  const url = new URL(window.location.href);
  url.hash = hash;
  window.history.replaceState(window.history.state, '', url);
}

function setReviewParams(params: URLSearchParams, selection: ReviewSelection): void {
  if (selection.reviewName !== undefined) {
    params.set('review', selection.reviewName);
    for (const parameter of ['base', 'target', 'baseMode', 'retainedReview']) {
      params.delete(parameter);
    }
  } else {
    params.delete('review');
    params.set('base', selection.baseCommitish);
    params.set('target', selection.targetCommitish);
    if (selection.baseMode === 'merge-base') params.set('baseMode', 'merge-base');
    else params.delete('baseMode');
    if (selection.retained) params.set('retainedReview', '1');
    else params.delete('retainedReview');
  }
}

/** A relative URL that opens another review the way its review tab does, at `fragment`. */
export function reviewHref(selection: DiffSelection, fragment: string): string {
  const params = new URLSearchParams();
  setReviewParams(params, { ...selection, retained: true });
  return `?${params}${fragment}`;
}

export function writeReviewLocation(selection: ReviewSelection): void {
  const url = new URL(window.location.href);
  setReviewParams(url.searchParams, selection);
  // Preserve unrelated URL parameters and fragments, except that a comment link's place belongs
  // to the review it was in.
  if (url.search !== window.location.search) url.hash = withoutLinkPlace(url.hash);
  if (url.href === window.location.href) return;
  window.history.replaceState(window.history.state, '', url);
}
