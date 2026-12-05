---
title: Make the summary-seeding race test fail when the race comes back
priority: p3
section: Tests
---

# Summary-seeding race test passes with the bug in place

The review-ops.integration.test.ts test "seeds the commit message only into the review whose
diff carries it, when requests arrive together" guards the fix in commit 8ad730d6
(`fix(server.ts): seed the committed summary only into the review whose diff carries it`).
It no longer catches that race. A reviewer put the bug back in a scratch copy, passing
`currentCommentSelection` to both `trackWorkingTreeReview` and `seedCommittedSummary` in
`serveDiff` (server.ts), and the test still passed in each of these versions:

- its pipelined requests as `GET /api/diff`, with a GET that selects (before `GET /api/diff`
  became read-only);
- the same requests against the read-only GET (today);
- the requests rewritten as JSON `POST /api/diff`, which is how the page selects a diff now.

Its pipelined requests are still GETs, which can no longer reach `seedCommittedSummary`, so the
final `commitMessage` `''` assertion holds whatever the seeding code does.

Either delete the test, or rebuild it around a POST interleaving that fails with the
8ad730d6 bug in place, for example by holding the first request in `readUserConfig` as the
same file's test "keeps --clean off another review whose diff overlaps one of the emptied
review" does. Not confirmed: whether that interleaving reproduces the race.
