---
title: Stabilize the tests that fail when the machine is heavily loaded
priority: p2
section: Testing
---

# Tests that fail under CPU load

Placeholder. Not started.

With several agents running, at load averages of 100 to 215 on 2026-11-08, full `pnpm vitest run` passes failed in these places, and the same tests passed alone or with `--maxWorkers=2`. The cause is established only where stated.

- `src/server/review-capture.test.ts`, "keeps large submodule preflight metadata outside the patch byte limit": hit its 5000 ms timeout at 5059 ms, and took 4720 ms in a passing run at load 147.
- `dev/dev-launcher.test.ts`: "opens the named review without putting it in the proxy target (JSONL: true)", which may be the empty-file read that `p1-20261109-dev-launcher-reads-empty-file.md` records, and two shutdown assertions, whose cause is not established.
- `src/client/App.agentUpdates.test.tsx`, "clears the approval label when an approval-change notification arrives", which failed under its earlier name, "updates the pending approval label when an approval-change notification arrives". Cause not established.
- `src/client/components/CommentsListModal.test.tsx`, "sends a general question and filters resolved conversations without navigating". Cause not established.
- `src/client/App.largeFiles.test.tsx`, "collapses files that become large on reload and keeps a loaded one open": hit its 5000 ms timeout in 24 of 24 runs at 47c5959 with 24 copies of the file running at once. With the fix in `p1-20261112-review-update-scrolls-to-top.md` all 24 copies passed, but the test failed once (7518 ms) in five full `src/client` runs. The test draws a 1025-row file in happy-dom on load, on Load diff, and again on reload; that this is where the time goes is not measured. On 2026-11-24, at load averages of 38 to 44, it timed out in two of the three full runs whose failures were recorded (5703 ms and 5278 ms), and "keeps a Load diff click made before viewed files finish loading" in the same file timed out once (5194 ms); alone, all three tests in the file took 1422 to 2324 ms.

On 2026-12-13 and 2026-12-05, full runs by two reviewers at once, sharing one worktree, failed
these as well; each passed when its file was rerun alone:

- `src/client/App.largeFiles.test.tsx`: "starts a file over 1024 changed lines collapsed,
  without ever rendering its rows" timed out at 5371 ms and at 7615 ms.
- `src/server/review-capture.test.ts`, "rebuilds a delta against an old blob larger than the
  capture limit": timed out at 5165 ms.
- `src/client/App.commentLinks.test.tsx`, "jumps to another comment without adding a history
  entry" (1928 ms). Cause not established.
- `src/server/server.test.ts`, "buffers live submissions during asynchronous startup until
  readiness": it picks a port with `getAvailablePort(4966)`, then posts to that port before
  `startServer` resolves. If another run takes the port first, `startServer` falls back to
  another one and the post reaches the other run's server. Reasoned from the code, not
  reproduced.
- One run also raised an uncaught `EPIPE`; see `p3-20261213-git-stdin-epipe-crashes-server.md`.

Each needs its cause found and the wait, clock or shared state fixed. A longer blanket timeout or a retry is not a fix.
