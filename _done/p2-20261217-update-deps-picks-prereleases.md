---
title: Keep update:deps from choosing a prerelease when the release-age gate holds back latest
priority: p2
section: Tooling
---

# update:deps picks prereleases under the release-age gate

`make preflight` runs `update:deps` (`pnpm update --latest --recursive`). On 2026-12-17 it moved
`mermaid` from `^12.4.0` to `^13.0.0-alpha.4` (commit 89b667bd). `latest` was 13.0.0, published
2026-12-16, so `minimumReleaseAge: 20160` in pnpm-workspace.yaml held it back. Since
pnpm/pnpm#16407, pnpm then falls back to a prerelease of the held-back release's major, here
13.0.0-alpha.4 (2026-11-26), instead of the newest stable release that passes the gate, 12.4.1
(2026-12-01). pnpm 12.26 has no setting that turns that fallback off. The alpha also failed
`pnpm check`: `MermaidDiagram.test.tsx`'s mock lacked the `width`, `height`, and `warnings` that
13's `RenderResult` requires.

## Outcome

pnpm-workspace.yaml lists `mermaid` under `updateConfig.ignoreDependencies`, so
`pnpm update --latest` leaves it on `^12.4.1`; a scratch run on 2026-12-17 confirmed it. Remove
the entry once 13.0.0 passes the gate on 2026-12-30, and give the test mock those three fields
in the same update. Another package gets the same fallback when its new major is still inside
the gate and a prerelease of that major is already past it; list it there too until that major
passes.
