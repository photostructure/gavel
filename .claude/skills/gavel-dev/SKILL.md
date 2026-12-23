---
name: gavel-dev
description: Request human review of this repository's changes through a built gavel UI. Use for an explicit gavel/viewer request or standing gavel-review instruction; reserve Vite for the agent's own UI checks.
metadata:
  internal: true
---

# Gavel development reviews in Claude Code

Read [the gavel skill](../../../skills/gavel/SKILL.md) and follow it. This supplement covers
only how to serve reviews while developing gavel itself.

## Serve a built UI

Human reviews must use built assets: a Vite page reloads whenever another session edits
`src/client`, which can lose unsent comments.

Use the launcher the user prescribed, otherwise `node dist/cli/index.js`. Resolve symlinks
to see which checkout's assets it serves; changing directories does not redirect a fixed
launcher. Then choose the build:

- If the launcher can serve an isolated build and other sessions are editing, build in a
  detached worktree at HEAD with this session's uncommitted changes applied.
- If a prescribed launcher is fixed to another checkout, or to this checkout while other
  sessions are editing it, do not build. Use its existing assets and tell the user which
  checkout supplies them. If the review needs new UI behavior that build lacks, stop and
  report that.
- Otherwise run `pnpm build` in the chosen checkout.

Report a build failure as a failure, not as the user being away. A running server keeps
serving the client it read at startup, so after a build launch a new server instead of
adding the review to an older one.

To check whether an existing build matches its checkout, run `node dev/build-info.js` there
and compare `commit` and `diffHash` with **About**'s **Built from commit** and
**Uncommitted changes** (`null` shows as **None**). Without a browser, run
`grep -lF <value> dist/client/assets/index-*.js` once per value: the build matches only when
both print a file. A `null` `diffHash` can be checked only in **About**. This covers the
client build on disk, not a running server, and not `dist/cli`, which a lone `vite build`
does not rebuild. A mismatch may be only another session's edit; a build without those rows is
a release build or predates them.

Launch from the reviewed Git root, with the shared skill's targets and flags:

- isolated uncommitted work: a supplied patch;
- a commit not yet on `main`: a named patch review, so a replay can update it
  (`git diff --full-index <sha>^ <sha> | <launcher> - --review <name>`);
- a commit on `main`: its SHA, with `--no-lgtm`.

Use the same launcher for companion commands. Share `server.ready.launchUrl`, or the
detached server's `server.background.url`, unchanged.

Run `review create` and `review update` from the server's worktree, because captures are
bound to the repository root. Give each additional patch review `- < <patch>`; with neither
`-` nor a redirect, creation captures that worktree's uncommitted tree. Make authorized
fixes in the owning checkout, then refresh the review with `review update`, before and after
an approval (see "Reviews After Approval" in AGENTS.md).

A server launched from a Claude Code session with `node dist/cli/index.js` sends verdicts
and comments to that session as an installed gavel would.

## Check the UI during development

Use `pnpm run dev <target> [base] --no-open` only for your own UI checks in Claude's
browser pane, with no extra `--` separator. It runs in the foreground and does not support
`--background`; retain its handle.

Companion commands use the API port from `server.ready`, not the Vite port. The API URL
serves a development placeholder, so open the Vite origin printed on stderr with the query
from `launchUrl`.
