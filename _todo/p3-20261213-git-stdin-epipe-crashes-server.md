---
title: A git command that exits before reading its input crashes the server with EPIPE
priority: p3
section: Server
---

# EPIPE from a git command's stdin is an uncaught exception

Placeholder. Not started.

`runGit` in `src/server/review-capture.ts` writes a command's input with
`command.child.stdin?.end(input)` and attaches no `error` listener to `stdin`. When git exits
before it reads all of that input, the write fails with `EPIPE`, and Node raises it as an
uncaught exception. In a running server that ends the process, and every open review with it.

Seen once, on 2026-12-13, in a full `vitest run` under load from two concurrent runs: Vitest
reported "Error: write EPIPE" from `runGit`, called by `staleCaptureFiles`, which pipes one
`<base>:<path>` line per file into `git cat-file --batch-check`. The test files involved passed
when rerun one at a time. Why git exited early in that run is not established, and no
reproducer exists yet.

Done means a test that makes git exit before reading its input (for example a missing
repository directory) and shows the failure reaching `runGit`'s caller as a rejected promise,
not as an uncaught exception.
