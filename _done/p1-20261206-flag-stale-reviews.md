---
title: Refuse named reviews whose uncommitted changes the working tree no longer holds
priority: p1
section: Server
---

# Refuse stale reviews of uncommitted work

Status: complete. Base commit `55eb7206`.

## Problem

On 2026-12-06 a photostructure.com session relaunched its gavel server from saved captures
(`sign-in-setup-page` and `compose-wizard-signin`, base `2da474ba`), as a restart sweep asked,
and sent the link. Between Dec 2 and Dec 4 another agent had rewritten
`content/guide/user-accounts.md` as `content/guide/sign-in.md` and committed it, and the
reviewed edits were gone from the working tree. gavel showed the old diff as current, Matthew
spent 20 minutes on edits that no longer existed, and Approve stayed enabled.

`compose-wizard-signin` was a piped patch (abbreviated `index` lines), not a native
working-tree capture, so a check limited to native captures would have missed it.

## Design

- Which captures are checked: a named review's capture with no `targetCommit` whose patch
  starts from its base commit, so its changes were uncommitted when it was captured. Every
  file section with an `index` line must name, as its old blob, the blob its old path has in
  `baseCommit` (an all-zero old blob: the path is absent there), and at least one section
  must have an `index` line. Native working-tree and pathspec captures qualify unless they
  hold only renames. A piped `git diff --full-index <sha>^ <sha>` of a commit in HEAD's
  history does not, because its old blobs predate HEAD. Revision captures (`targetCommit`)
  are commits and never checked.
- When a capture is stale: some file section of its patch fails `git apply -R --check` on
  the working tree, so the working tree no longer holds that file's captured changes. Each
  failing file is listed with the newest commit in `<baseCommit>..HEAD` that touched its
  path or old path, when there is one.
- When it runs: when the server registers a named review (launch with `--review`,
  `review create`, which also restores a saved review, and `review update`), before it
  changes anything.
- What it does: it refuses the capture. Launch exits with an error, and `review create` and
  `review update` get HTTP 422; the error names each stale file and its commit. The server
  never holds a stale review, so no agent can send a link to one.
- Not covered: a review that goes stale while it is open. gavel does not check it again.
- The check accepts a submodule pointer's base object (`git cat-file` prints it with
  `submodule`), strips paths the way the parser does, so patches made with `diff.noprefix`
  are checked, and passes `--whitespace=nowarn` so `apply.whitespace=error` cannot refuse a
  reversed patch that removes trailing whitespace.
- A copy that `diff.renames=copies` detected is not checked: reversed, git apply recreates
  its source, which already exists. The capture's other files are still checked.
- Binary files that have only `Binary files … differ` (plain piped `git diff`) cannot be
  checked by git apply and never read as stale.

## Decisions

- D9-23 A (Matthew's pick, relayed by the CTO session): gavel and the gavel skill catch
  stale reviews.
- 7E-5 A (Matthew's pick, after he asked whether the first version was over-engineered):
  refuse a stale capture when the server registers it. Rejected: the first version, which
  also checked on every snapshot, showed a banner, refused Approve with a `review.stale`
  event that the inbox and `gavel wait` delivered, and added `stale` to the snapshot schema.
  Those parts guarded a review going stale while open, which the incident did not involve.
  Rejected: keeping the banner without the Approve refusal, which still needs per-review
  stale state in the server and the page.
- A commit after the base that touched a captured file does not make the review stale by
  itself: when the reviewed edits were committed as they were, or another session committed
  other hunks of the same file, the working tree still holds the reviewed changes. The commit
  is named only for a file whose changes are gone. Rejected: refusing every touched file,
  which would refuse shared-checkout reviews whenever another session commits the same file.
- Reverse apply, not content equality: another session's edit elsewhere in a captured file
  leaves the review current. An edit within git apply's three lines of context makes it stale.
- The check does not cover a piped patch whose old side is not the base commit, such as
  `git diff main -- <paths>` on a branch with commits, or a commit piped into a checkout that
  does not contain it; the second is refused as stale. A patch without `index` lines,
  including a capture of only pure renames, is not checked either. The skill has the agent
  check these with `git apply -R --check`.
- The skill tells agents to recapture a refused review only when their own changes to those
  files are in the working tree, with the review's pathspecs or patch source:
  `review update` without them captures the whole uncommitted tree. Matthew asked that an
  agent relaunching a capture older than about 15 minutes also confirm the change is still
  correct and wanted.

## Outcome

`staleCaptureFiles` in `review-capture.ts` does the check, and `staleRefusal` in `server.ts`
turns its result into the launch, create, and update refusal. Run on the incident's saved
captures, the check flags every file of both reviews and names `4d072669` for
`content/guide/user-accounts.md`.

Vetoed in review: catching a reverted capture of only renames, because a patch without `index`
lines cannot be told apart from a piped commit's patch; the skill has the agent check such
patches.
