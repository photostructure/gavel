---
title: Show a reviewer only what changed since the version they approved, inside the same named review
priority: p2
section: Review server
---

# TPP: Changes since the approved version

## Summary

When an agent runs `review update` on a named review, the reviewer sees the whole
diff again, and Approve moves to the new version without the reviewer looking at
it. To avoid the re-read, gavel's own AGENTS.md ("Reviews After Approval") told
agents to open a separate review holding only the unseen diff, which splits one
change's comments and approval across tabs. After a rebase, the reviewer has no
way to tell which commits of a stack changed.

This plan adds a "changes since vN" view to a named review, records which version
the reviewer approved, carries comment threads across a recapture whose hunks did
not change, and documents a `git range-diff` recipe that updates each review of a
rebased stack in place.

## Current phase

Next: the maintainer's review of task 8 in gavel.

- [x] Design settled: see Decisions and Solutions
- [x] Viewed-file hash ignores hunk line numbers: `getDiffContentForHashing` in
      `src/client/utils/diffUtils.ts`, pinned by `pnpm test diffUtils`
- [x] `approvedVersion` recorded and exposed: `pnpm test conversation-approval named-reviews.integration`
- [x] Hunk matching between two capture versions: `captureDelta` in
      `src/server/capture-delta.ts`, `pnpm test capture-delta`
- [x] Server returns the delta for a `since` version: `pnpm test named-reviews.integration`
- [x] Reviewed version recorded and served (task 4): `pnpm test conversation-approval named-reviews.integration`
- [x] "Changes since vN" view in the web UI (task 5): `pnpm test changesSince ChangesSince App.namedReviews`; play-tested by the maintainer with task 3 on 2026-11-23
- [x] Threads carried across an unchanged hunk (task 6): `carryLineRange` in
      `src/server/capture-delta.ts` and `carryThreads` in `src/server/server.ts`,
      `pnpm test capture-delta named-reviews.integration`
- [x] What changed inside a changed hunk since vN (task 8): `unchangedLines` and
      `droppedLines` from `captureDelta`, marked by `hideUnchangedChunks` and
      `sinceMark`, `pnpm test capture-delta changesSince DiffChunk DiffViewerHeader`;
      play-tested by the maintainer on 2026-11-24
- [x] Docs and skill updated (task 7): AGENTS.md "Reviews After Approval", both
      gavel `SKILL.md` copies, `references/reviews.md` "Update a rebased stack", and
      the gavel-dev skill
- [ ] Reviewed

## Decisions

Accepted as recommended on 2026-11-21 (5A-1 A, 5A-2 A, 5A-3 A):

- Approve keeps following a changed recapture, as `onRevision` does today, so a
  reviewer's Approve still covers the fixes their comments asked for. The review
  shows the version the reviewer approved, opens on the changes since it, and the
  snapshot exposes that version so an agent can tell the reviewer has not seen
  the newer code. What an agent may commit does not change.
- gavel does not pair rebased commits. The agent runs `git range-diff` and runs
  `review update` on each paired review with the new commit's patch; gavel's part
  is the hunk matching and thread carryover below. Unnamed commit reviews
  (`gavel <sha>`) get none of this beyond viewed-file marks.
- The viewed-file hash stops including hunk line numbers, fixed in its own commit
  before this plan's work.

The maintainer's own context (2026-11-22): they do not use per-file viewed marks;
they scroll through the whole review, then comment, go to the agent session, or
press Shift+A. So the "since" point comes from the reviewer's actions, not from
viewed marks.

Accepted as recommended on 2026-11-22 during a replan of the web UI task:

- The default "since" version is the reviewer's last action on the review (5A-8
  A): a new comment or reply, or a verdict set or cleared. Prior art uses the same
  anchor: the VS Code GitHub extension's `LatestReviewCommit` (any submitted
  review, comment-only included) and Graphite's "hide reviewed changes". The page
  opening does not count, since a tab left open would count a recapture as seen.
- An unchanged hunk inside a changed file becomes an "Unchanged since vN · Show"
  row (5A-6 A); a hunk holding an unresolved thread stays shown (5A-10 A, narrowed
  by 5A-15 A on 2026-11-23, accepted as recommended: a resolved discussion is
  finished, and keeping it shown made discussed hunks pile up in every later
  round; Show or a link to the thread reveals it).
- A file with nothing new leaves the scrolling diff and stays in the sidebar
  dimmed (5A-9 A), as Gerrit and Reviewable drop unchanged files.
- A switch says which view is shown and switches between the changes since the
  reviewer's last action and all the changes a commit would include; the u key
  does the same (5A-14 A, accepted as recommended on 2026-11-23 after the
  maintainer asked for the most intuitive way to see both). It replaced the
  sidebar version picker of 5A-11 A, which the play test showed read as a version
  list rather than "only new changes"; comparing against an arbitrary older
  version was dropped with it. The maintainer then moved the switch from a banner
  above the diff to the top of the Files changed sidebar, because the banner
  scrolls away, and asked that its button not be green (2026-11-23). The switch is
  two segments. The chosen one takes the file list's selection color
  (`.file-tree-row-selected`, 18% `--color-blue-500`) with a blue outline, and the
  other sits on the header's own background, in both themes: a one-shade
  difference left it unclear which was chosen, and white read as a highlight (the
  maintainer, 2026-11-23).
- In a play test of v2 three things read wrong (5A-16 A, accepted as recommended
  on 2026-11-23): the file header's "removed" pill also counted hunks a revision
  had replaced, so it now reads "N hunks revised or removed" (5A-17 A, accepted as
  recommended: subtracting the file's new hunks, the first fix, hid a real removal
  next to an unrelated new hunk; pairing hunks by base range waits for task 8); an
  unchanged hunk kept open by a thread or Show
  looked like new work, so it carries an "Unchanged since vN" label; and a changed
  hunk shows its whole change against the base, not what changed inside it since
  vN, which became task 8.

Accepted as recommended on 2026-11-24 (5A-19 A): in the changes-since view, a
changed hunk marks its added and deleted lines one by one. A line the earlier
version had is dimmed ("Already in vN"), and a new one gets a blue bar at its left
edge ("New since vN"), in unified and split views. Lines match by sign and text
against the earlier version's revised or removed hunks of the same file, so a
merged or split hunk needs no pairing rule, and line numbers, comments and links
work as before. The file header's "revised or removed" pill adds how many of
those earlier lines no hunk kept. Rejected: a per-hunk toggle to a diff of vN's
version against the current one (5A-19 B), which needs a second kind of hunk
whose line numbers belong to vN and a rule to pair hunks a rebase shifted; and
leaving changed hunks as they were (5A-19 C).

5A-5 (order against in-flight `DiffViewer.tsx` edits) closed unanswered when those
edits landed; 5A-7 was withdrawn in favor of 5A-9; 5A-12 (a single hide switch)
and 5A-13 (a filter menu with radio choices or one checkbox per approval) were
withdrawn in favor of 5A-14.

## Required reading

- AGENTS.md, especially "Design Principles" and "Reviews After Approval"
- `skills/gavel/SKILL.md` "Act on verdicts" and `skills/gavel/references/reviews.md`
  "Refresh a capture"
- `src/server/named-reviews.ts` (`NamedReviewStore.update`, `versions`)
- `src/server/conversation.ts` (`Conversation.setCapture`, `onRevision`,
  `recordApproval`, `setVerdict`)
- `src/server/git-diff.ts` (`GitDiffParser.parseChunks`)
- `src/client/components/VerdictControl.tsx`
- `src/client/utils/outdatedComments.ts` (`isThreadOutdated`)
- `src/client/hooks/useViewedFiles.ts`
- `p2-20261107-server-only-review-state.md`: viewed-file marks are planned to move
  to the server (A2-17); this plan adds no new browser-only review state
- `p3-20261117-capture-update-recollapses-viewed-files.md`: the same recapture
  path re-collapses viewed files

## Lore

- Every capture version's patch is already kept: `NamedReviewStore` holds a
  `versions` map, and the saved review keeps `captures[]` with each version's
  `patchDigest` and `baseCommit`, restored by `NamedReviewStore.restore`. No new
  storage is needed to compare two versions.
- `GET /api/reviews/:name?version=N` returns that version's `files`, but those are
  `CapturedFile` entries with hunk ranges only, no line content or header context,
  and `/api/diff` serves only the current version. The client cannot match an
  earlier version's hunks from the existing API; task 3 adds a server answer.
- `GitDiffParser.parseChunks` drops Git's `\ No newline at end of file` marker, so
  two patches that differ only in a final newline parse to identical `DiffFile`s.
  Hunk matching must read the raw patch text, not parsed files.
- `patchDigest` is a digest of the raw patch bytes (`review-capture.ts`). After a
  rebase onto upstream changes to a commit's files, `git diff --full-index` blob
  lines and hunk offsets change, so an unchanged commit still advances the
  version. Hunk matching must ignore those.
- `Conversation.setCapture` re-records Approve on every changed capture with
  origin `agent`, overwriting `approval.captureVersion`. After a follow, nothing
  records which version the reviewer actually approved; task 1 adds that.
- Re-approving goes through `olderApproval` in `App.tsx`: while Approve stands on
  an earlier capture, `VerdictControl` shows an unpressed "Approve vN" with Clear,
  and the `onVerdict` guard lets Shift+A send approve. Otherwise a pressed Approve
  button clears on click and Shift+A skips the verdict already shown, and
  `Conversation.setVerdict` ignores a repeat of the verdict at the same version.
- Hidden chunks keep their index with no lines, so code that addresses a file's
  first line looks for its first chunk with lines (`navigationFilters` `file`,
  `handleFileOpened`), and a line jump into a hidden hunk reveals it first
  (`handleNavigateToDraftLine`, `canShowLinkedLine` search `canonicalFiles`).
- `captureDelta` pools hunks per path, not per record: Git writes a typechange
  as a deletion record and an addition record for one path, and a rebase can
  drop one of them. A file with no hunks (binary, rename-only, mode-only, empty)
  has nothing to hide hunk by hunk; its `headerUnchanged` compares the whole
  record, whose `index` line names the content. For a file with hunks,
  `headerUnchanged` ignores the `index` and similarity lines, which a rebase
  recomputes, so a mode or rename change beside unchanged hunks still shows.
- `isThreadOutdated` marks every thread outdated when its `capture.version`
  differs from the shown capture. `review update` moves a line thread to the new
  capture only when it was anchored to the version just replaced and its hunk
  pairs one-to-one with an identical new hunk; a thread already outdated stays
  so, as does one on a line outside every hunk (expanded context) or on a hunk
  that repeats. The carry writes the comment session directly, because
  `updateCommentSession` keeps a saved thread's capture (`resolveThreadCapture`).
- Before the hash fix, `useViewedFiles` restored viewed state across a rebase from
  its per-repository (path, hash) index only when the file's hunk headers were
  byte-identical, so a hunk shifted by upstream edits showed "changed since
  viewed". The fix bumped `VIEWED_HASH_VERSION` to 2; viewed records saved before
  it show as changed once.
- The ps-brief skill (PhotoStructure) is said to run `gavel <new> <previous>` and
  `git range-diff` by hand for delta re-briefs; this was not found in the
  photostructure `.claude/` directory or the coding-skills repo on 2026-11-21.
  Update ps-brief after this plan lands.

## Solutions

### Preferred: filter the current capture's hunks against an earlier version

The server compares the raw hunk text of the two versions' patches, file by file
at the same path. A hunk's text is its lines from the patch, including any
`\ No newline at end of file` marker, plus its header context, with the
`@@ -a,b +c,d @@` numbers removed. Matching is one-to-one: each vN hunk can
account for one current hunk. When a hunk text occurs more often in the current
patch than in vN (the same edit made in two identical places), every copy of it
counts as changed, because which copy is new cannot be told. The view hides
unchanged hunks and keeps the current capture's line numbers, so comments, links
and expansion work as they do now.

What this does not cover:

- A hunk that vN had and the current capture lacks (a reverted change) has
  nothing to show in the current patch. Each file shows "N hunks revised or removed",
  and files present only in vN are listed by path.
- An edit next to an unchanged hunk can merge or split hunks; the merged hunk
  counts as changed and shows in full.
- A renamed file matches by its new path only, so a rename counts as all-changed.
- Comparing against any other earlier version: the sidebar picker that offered it
  was replaced by the switch (5A-14 A).

The comparison point is `reviewedVersion`, the version of the reviewer's last
action, when it is older than the current capture. A switch at the top of the
Files changed sidebar, or the u key, switches between the changes since that
version and all changes.

### Rejected

- A separate review holding only the unseen diff (AGENTS.md before task 7): splits one
  change's comments and approval across tabs.
- Diffing vN's target file contents against the current target contents: when the
  versions have different `baseCommit`s, as after a rebase, upstream changes show
  up as changes the agent made.
- Matching in the client from parsed `DiffFile`s: the parser drops the final-newline
  marker, and the API serves no earlier version's lines.
- "Since I last viewed": viewed marks are per file in browser storage and record
  no capture version, so they cannot name a comparison point.
- Hunk-level viewed marks: more stored state for an answer the version delta
  already gives.
- Keeping the version number when a recapture differs only in line numbers and
  blob IDs: the new patch has new line numbers, and anchors, expansion and image
  blobs read the stored capture, so swapping bytes under one version would break
  them. The version advances; the delta is empty and threads carry over.
- `git patch-id` for hunk identity: it ignores whitespace changes, which hides
  whitespace-only edits in YAML, Python and Markdown, and imported patches would
  still need an in-process match.
- Server-side pairing of rebased commits (5A-2 B): gavel would have to model
  stacks, store old and new ranges, and reimplement range-diff's commit matching.
- Clearing Approve on a changed recapture (5A-1 B): every requested-fix round
  would need another click, against the approval rules in AGENTS.md and the
  maintainer's instructions.

## Tasks

1. `approvedVersion` on `ReviewApproval`: set to the capture version when the
   reviewer sets Approve, left alone by an agent-origin follow, and cleared with
   the verdict. `setVerdict` with approve while already approved at an older
   version updates it and emits `review.approval`. Exposed in `comment snapshot`.
   Acceptance: `src/server/conversation-approval.test.ts` cases for follow (field
   kept), re-approve (field advances), clear and reject (field absent); the
   capture-replacement case in `src/server/named-reviews.integration.test.ts`
   checks the snapshot after a follow and after a re-approve over HTTP. Done; the
   `approvedVersion` lines in both skills' `SKILL.md` and in
   `references/reviews.md` landed with it.
2. Hunk matching: a pure function over two raw patches that returns, per current
   file, which hunks are unchanged and how many vN hunks are gone, plus vN-only
   paths. Acceptance: unit tests covering a pure rebase (shifted offsets, changed
   blob lines: everything unchanged), one edited hunk, a reverted hunk, a merged
   hunk, a whitespace-only edit (changed), adding or removing a final newline
   (changed), the same edit repeated in two identical places where vN had one
   (both changed), and a rename. Done as `captureDelta`; review added cases for a
   typechange's two records, a mode change beside unchanged hunks, a binary file,
   and a rename whose similarity percentage a rebase recomputed.
3. Server delta: `/api/diff` for a named review accepts `since=N` and returns,
   with the current diff, `captureDelta`'s answer: each hunk's unchanged flag,
   each file's `headerUnchanged` and removed-hunk count, and the vN-only paths.
   Acceptance: the 'answers which hunks changed since an earlier capture version'
   case in `src/server/named-reviews.integration.test.ts` covers a valid `since`,
   `since` equal to the current version (nothing changed), an unknown version
   (HTTP 404), an invalid one (HTTP 400), and `since` without a named review
   (HTTP 400). Done; the response's `delta.files` pairs by position with `files`,
   because `captureDelta` folds a typechange's two records as `GitDiffParser`
   does.
4. Reviewed version (server): `Conversation` records `reviewedVersion`, the
   capture version current when the reviewer last added a comment or reply, set a
   verdict, or cleared one (edits and deletions do not count). It is saved and
   restored with the review, and `GET /api/diff` for a named review returns it.
   Acceptance: `Conversation` cases for each action that sets it and for edits that
   do not; a save-and-restore case; the `/api/diff` integration case.
5. Web UI, the "changes since vN" view:
   - `useReviewApproval` also returns `approvedVersion`. When `reviewedVersion` is
     older than the current capture, the page fetches `since=<reviewedVersion>`.
     A switch at the top of the Files changed sidebar names the event ("your approval of v2", "your last
     review of v2") with the new hunk and file counts, and switches to all
     changes and back; so does the u key.
   - A presentation step after `hideWhitespaceChanges` in `navigableFiles` keeps
     every chunk's index: an unchanged chunk keeps no lines and renders as an
     "Unchanged since vN · Show" row. A merged chunk is hidden only when every
     hunk in its `originalIndices` is unchanged, and a chunk holding an unresolved thread
     stays shown.
   - A file whose every hunk and header is unchanged renders nothing in the diff,
     navigation skips it as it skips collapsed files, and the sidebar lists it
     dimmed; clicking it there reveals it. A revealed hunk or file stays revealed
     until the capture changes or the view is switched.
   - A file header notes "N hunks revised or removed"; paths only vN changed are
     listed once above the files.
   - While `approvedVersion` is older than the current capture, the Approve button
     is not pressed, reads "Approve v<current>" with the tooltip "You approved
     vN", and sends approve; a "Clear" button beside it sends clear; Shift+A sends
     approve (the `onVerdict` guard in `App.tsx` allows it in that state).
     Acceptance: unit tests for the presentation step (hidden chunk keeps its index,
     commented chunk stays, merged chunk rule); Testing Library tests for the hidden
     row and Show, the dimmed sidebar file, the switch and u, the removed-hunk note,
     Approve v<current>, Clear, and Shift+A; a play test with the maintainer, which
     also covers task 3.
6. Thread carryover: on `review update`, a thread anchored in a hunk that task 2
   calls unchanged moves to the new line numbers and the new `capture`; others
   stay outdated. Done on the server so snapshots show it. Acceptance:
   `conversation.test.ts` or `named-reviews.test.ts` cases for a carried thread, a
   thread on an edited hunk (outdated), and a review-scope thread (unaffected).
7. Docs, in the same commits as the behavior they describe:
   - AGENTS.md "Reviews After Approval": replace "Never recapture a review the user
     approved, or ask them to approve it again" and "go in a new review that holds
     only the diff the user has not seen" with: update the approved review in
     place with `review update`; the reviewer reads the changes since the version
     they approved. Keep the list of changes that need no new verdict, and give
     the check for the rest: commit only once a fresh snapshot shows
     `approval.approvedVersion` equal to `capture.version`. Asking for that
     re-approval is allowed, since the reviewer reads only the delta. Rewrite the
     kept sentences that point at the separate review ("That new review needs no
     verdict…", "Second-opinion passes after an approval also cover only that
     diff") to name the changes since the approved version instead.
   - `SKILL.md` "Act on verdicts", in both `skills/gavel/` and `.codex/skills/gavel/`,
     keeps requiring `approval.verdict: approve` (5A-1); the `approvedVersion`
     check is this repository's rule, not the shipped skill's. Add that the
     changes since the approved version are waiting in the delta view.
   - `references/reviews.md` "Refresh a capture": the delta view; a new "Update a
     rebased stack" section: run
     `git range-diff <old-base>..<old-tip> <new-base>..<new-tip>`, run
     `review update` with each paired commit's new patch, create a review for each
     new commit, withdraw the review of each dropped commit.

8. Lines new since vN inside a changed hunk (5A-19 A): `captureDelta` returns each
   file's `unchangedLines`, the added and deleted lines vN already had (every line
   of an unchanged hunk, and the lines of changed hunks that match a line of vN's
   revised or removed hunks one-to-one by sign and text), and `droppedLines`, the
   lines of those vN hunks that nothing kept. `hideUnchangedChunks` marks every
   added and deleted line of a changed chunk that holds at least one seen line;
   `sinceMark` gives each view the classes and tooltip: the dimming goes on the
   line's text, and in the unified view the bar goes on the sign cell, whose opaque
   background would cover a bar on the code cell. Acceptance:
   `capture-delta.test.ts` cases for a revised hunk, a merged hunk, and a hunk the
   current patch still has (its lines are not borrowed); `changesSince.test.ts`
   for the marks and an unmarked all-new chunk; `DiffChunk.test.tsx` for both
   views; `DiffViewerHeader.test.tsx` for the dropped-line count; a play test.
   Not covered: lines match per file in file order, so a hunk new since vN that
   sits above a revised hunk can take a common line such as `}` from it, and that
   new line then reads as one the reviewer saw. A line's final-newline marker is
   part of its text, so adding or removing a final newline marks the line new.

## Working log

- 2026-11-21, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Wrote this plan and the viewed-file hash fix. The original brief said viewed
  state "resets" after a rebase; reading `useViewedFiles` showed the per-repository
  index restores it and the defect was hunk line numbers in the hash. Reviewed this
  plan with second-opinion, reviewers Codex `01a200a9-2435-7be2-aae9-493adf4c5dfd`
  and Claude `9aed1182-3184-4370-8646-3d4e5a8c4fa5`. Accepted: R594-A (no
  checkable rule for when a fix needs a new verdict), R594-B (the pressed Approve
  button clears instead of re-approving), R594-C (the API serves no earlier
  version's hunk lines), R557-A (one vN hunk could hide two identical current
  hunks), R557-B (the parser drops the final-newline marker), R594-D (turning the
  pressed Approve button into "Approve v<current>" removed the wide header's only
  clear control).
- 2026-11-21, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Task 1. Missteps: the plan named `conversation.test.ts` and `server.test.ts` for
  the tests, but the approval cases live in `conversation-approval.test.ts` and
  `named-reviews.integration.test.ts`; and Lore claimed Shift+A re-approves, which
  the `onVerdict` guard in `App.tsx` prevents (caught by the Codex reviewer).
  Reviewed the task 1 diff, 2 passes, Codex `01a20142-088d-75d3-96fc-76d0a86c0f43`
  and Claude `e23f0698-6701-4770-87f0-317e353f7b8a`: R798-A accepted (the Codex
  copy of the skill lacked the `approvedVersion` sentence).
- 2026-11-22, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Task 2. Misstep: the first version paired a path's records by position, which a
  rebase that drops one record of a typechange breaks (R998-B); pooling hunks per
  path replaced it. Reviewed the task 2 diff, 4 passes, Codex
  `01a20483-8747-7a71-92cd-fc579af82d68` and Claude
  `f05d1cfa-f8f1-4b59-8946-3046ad44e69b`: R533-A/R998-A (a typechange's second
  record overwrote the first), R533-B (no answer for files without hunks),
  R533-C (a mode change beside unchanged hunks went unreported), R533-D (a
  recomputed similarity percentage marked a rename changed) and R998-B accepted;
  one Minor (use `!`) vetoed because oxlint forbids non-null assertions.
- 2026-11-22, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Task 3. Missteps: the plan named `server.test.ts` for the tests, but the
  named-review HTTP helpers live in `named-reviews.integration.test.ts`; and the
  first version returned one delta entry per patch record while the served diff
  folds a typechange into one file (R016-A). Reviewed the task 3 diff, 2 passes,
  Codex `01a204a7-0f8a-7bf3-971d-149095c85b0f` and Claude
  `95d56fb0-3cca-4bd4-b6c1-6b590c63bb98`: R016-A accepted; vetoed a Minor that a
  misspelled review answers 400 (the `/api` middleware answers 404 first).
- 2026-11-22, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Replanned the web UI task with the maintainer (prior art from GitHub, Gerrit,
  Reviewable, Critique, Phabricator, GitLab, Azure DevOps, Graphite), then built
  tasks 4 and 5. Missteps: hidden chunks with no lines broke every caller that
  assumed a file's first line is chunk 0 (`]`/`[`, `{`/`}`, opening a file); a
  delta that arrives after an opening link hid its target; an inline arrow passed
  to the memoized `DiffViewer` would have re-rendered every file. Reviewed tasks
  4 and 5, 4 passes, Codex `01a2069f-72cc-78e3-8461-0a727786bc25` and Claude
  `27fceac1-ea8a-4a4d-afb8-82d9619f153d`: R824-A/B/C and R506-A through G
  accepted; Codex's Changelog note on the server commit vetoed (only the page
  reads `reviewedVersion`). Left open, reported: a new thread records the
  server's current capture rather than `thread.capture`; unsent drafts do not
  keep a hunk shown; the delta fetch re-runs the whole `GET /api/diff` handler;
  the delta arrives after first paint, so hunks collapse after showing. The
  maintainer's play test then moved the version picker to a banner and on to a
  segmented switch in the sidebar (5A-12 to 5A-14), and passed on 2026-11-23.
- 2026-11-24, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Task 6. Reviewed the task 6 diff, 2 passes, Codex
  `01a20dfd-d142-79e3-af49-42f4717db7d7` and Claude
  `258ffb97-c099-46f1-b2df-33398a73f6f0`: R571-A accepted (the `CaptureAnchor`
  schema description and `references/feedback.md` said a thread's capture never
  moves).
- 2026-11-24, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Task 7. Reviewed the docs, 3 passes, Codex
  `01a20e24-8666-77b1-b36e-d9a90fc3bc9f` and Claude
  `e6931f7d-a7db-4bb6-b76f-afc2a638c76a`: R714-A/R466-A (a stack's first commit
  launched by SHA has no name, so `review update` cannot reach it), R714-B (a
  clean replay would have needed a new verdict), R714-C (gavel-dev still launched
  unlanded commits by SHA) and R466-B (the docs promised every thread on an
  unchanged hunk stays current; repeated hunks do not carry) accepted.
- 2026-11-24, Claude Code `44812c1c-b80d-4efd-b173-84eefe35d45a`, primary checkout.
  Task 8. Reviewed it, 3 passes, Codex `01a20ea7-2f7c-7cd1-bd76-5766670739ff` and
  Claude `8d2b005f-c1c0-4e70-8f47-945173151578`: R503-A (a final-newline change
  marked every line seen), Codex's unified-bar item (the opaque sign cell hid the
  bar) and R503-B (moving the bar dropped the unified dimming) accepted. Misstep:
  the first `unchangedLines` covered only changed hunks, so a chunk merged by
  expansion would have marked an unchanged hunk's lines new.
