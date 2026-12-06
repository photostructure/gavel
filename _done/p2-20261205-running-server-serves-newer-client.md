---
title: Stop a long-running server from serving a client built after it started
priority: p2
section: Server
---

# A running server serves a newer client than its own code

Status: complete. Base commit `cd6e11da`.

## Problem

Seen on 2026-12-05: the `albums-plan` server started at 08:46 with `--keep-alive`, and
`pnpm build` at 16:53 rewrote `dist/` with ae2d14e2 (`POST /api/diff`). The process kept its
old routes, but `express.static` read `dist/client` from disk per request, so a reload got the
new page. Its `POST /api/diff` got `404 Cannot POST /api/diff` as HTML, which `App.tsx` shows
as "Failed to fetch diff data". `npm install -g` and a name-only `npx @photostructure/gavel`
both upgrade in place (npx installs every version of a name-only spec into one `_npx`
directory), so users who upgrade with a server running hit the same failure. Tabs already open
also lost lazily loaded chunks (Mermaid, Prism languages) whose hashed names a build changed.

## Outcome

`clientSnapshot` in `server.ts` reads every file under `dist/client` into memory when the
server starts and serves only those, so a server's page always matches its routes until it
restarts. It costs the size of `dist/client` (7.2 MB on 2026-12-05) per running server.
Servers started on 8.1.0 or earlier still read from disk, so the upgrade to the first release
with this change breaks their reloaded tabs once; its changelog tells users to restart them.

Rejected: rolling back the breaking changes (the next one breaks old servers again), and
keeping old routes for old pages (AGENTS.md keeps no compatibility paths for older builds).
A build ID that lets the page tell a mismatched server to restart covers only that one
upgrade from 8.1.0 and was not built.
