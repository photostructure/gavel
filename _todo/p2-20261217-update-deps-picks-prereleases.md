---
title: Keep update:deps from choosing a prerelease when the release-age gate holds back latest
priority: p2
section: Tooling
---

# update:deps picks prereleases under the release-age gate

`make preflight` runs `update:deps` (`pnpm update --latest --recursive`). On 2026-12-17 it moved
`mermaid` from `^12.4.0` to `^13.0.0-alpha.4` (commit 89b667bd). `latest` was 13.0.0, published
2026-12-16, so `minimumReleaseAge: 20160` in pnpm-workspace.yaml held it back. pnpm then took
the newest version old enough to pass the gate, 13.0.0-alpha.4 (2026-11-26), instead of the
newest stable one, 12.4.1 (2026-12-01). The alpha also failed `pnpm check`:
`MermaidDiagram.test.tsx`'s mock lacked the `width`, `height`, and `warnings` that 13's
`RenderResult` requires.

The fix should keep `update:deps` on stable versions, or have preflight fail when a dependency
range names a prerelease, so a release cannot ship one unnoticed. Not yet checked: whether pnpm
has an option that excludes prereleases from `update --latest`.
