# Repository Guidelines

## Project Structure & Module Organization

The TypeScript sources live under `src`, split by runtime: `src/cli` handles command parsing and Git integration, `src/server` hosts the Express diff service, `src/client` renders the React web UI, and shared helpers sit in `src/utils` and `src/types`. Unit and integration tests live next to the code they cover as `*.test.ts` or `*.test.tsx`. `docs/images/` holds the README's images, and `docs/syntax-sample/` holds sample files for checking how the Markdown and notebook previews render. Built artifacts land in `dist/` after `pnpm build`; do not edit them manually. Static assets for the UI reside in `public/`, while automation scripts live in `scripts/`.

## Build, Test, and Development Commands

- `pnpm install` — install workspace dependencies (Node ≥22.14.0; use `mise` to stay aligned).
- `pnpm dev` — run the local development loop (boots the CLI server and UI with hot reload).
- `pnpm build` — generate the CLI bundle and production web assets via TypeScript project references and Vite.
- `pnpm test` / `pnpm test:watch` — execute the Vitest suite once or in watch mode.
- `pnpm check` and `pnpm format` — run oxlint type-aware checks and check oxfmt formatting before you commit; `pnpm check:fix` and `pnpm format:fix` apply the fixes.
- `make preflight` (or `pnpm run preflight`) — the full pre-release check: update dependencies and pinned GitHub Actions, format, lint (oxlint and knip), build, test, and scan production dependencies with Snyk (`pnpm run snyk`, which needs `pnpm exec snyk auth` first).

## Design Principles: Keep It Simple

Every change should leave the code with fewer things to understand, not more. When two designs both work, choose the one with less code and fewer moving parts, and say what it does not cover. These follow Kent Beck's rules of simple design: the code passes its tests, reveals its intent, says each thing once, and has the fewest elements that do all of that.

- **YAGNI.** Build only what a current caller needs. Add no option, parameter, config, hook, extension point, or abstraction for a case nobody has asked for. Three similar lines are better than a premature helper; extract one when the duplication is real and its shape is clear.
- **KISS.** Prefer the most direct design: a plain function over a class, a parameter over a context, a direct call over an event, and code in the file that uses it over a new module only that file imports. Split a file when the split removes coupling or conflicts that actually happen, not to make files shorter.
- **Delete first.** Remove code a change makes obsolete in the same change, and delete dead code rather than keeping it "just in case". gavel has one user and its servers are ephemeral, so keep no compatibility paths for older gavel builds, data shapes, flags, or endpoints.
- **Fail visibly.** Add no guard for a state that cannot happen, no default in place of an error, and no try/catch that only logs. If data should always exist, read it without checking.
- **HTTP methods mean what RFC 9110 says.** GET and HEAD never change state, including creating
  an empty record on first read. The one exception is presence: a GET that stays open, such as
  `gavel wait`'s `/api/conversation/events?listener=…`, may show its listener as attached until
  a second after it closes, so the badge stays steady between polls. PUT replaces the resource
  at its path, DELETE removes it, and POST does anything else. A GET and a PUT on the same path
  read and write the same thing. Browsers send an `Origin` with every POST, PUT, PATCH, and
  DELETE, so `requestRefusal` refuses one that another site's page sends; nothing refuses its
  GETs.
- **One kind of change per commit.** Keep structural moves separate from behavior changes, so a reviewer can read a move as a move.

Necessary complexity stays; speculative complexity goes. A review finding that asks for more guards, options, or layers than these rules allow is a defect in the review.

## Coding Style & Naming Conventions

The codebase uses strict TypeScript (`tsconfig.strictest`) and 2-space indentation; avoid `any` and prefer explicit types. Import types with `import type` and keep module order consistent; oxlint enforces unused imports/variables and type-aware safety rules. React components live under `src/client`; use PascalCase filenames for components, kebab-case for utilities, and co-locate UI-specific helpers when practical. Run `pnpm format:fix` before submitting to apply oxfmt formatting.

## Testing Guidelines

Vitest with the `happy-dom` environment drives unit and integration coverage, and React work should lean on Testing Library helpers. Place new tests alongside the implementation using the `name.test.ts[x]` pattern and prefer descriptive `describe` blocks tied to features. Ensure asynchronous flows await their assertions and cover both CLI (`src/cli`) and server (`src/server`) branches when they change; use `pnpm test --no-file-parallelism` if watchers behave flakily in CI.

Git and CLI integration tests run real subprocesses against temporary repositories, as `src/cli/index.integration.test.ts` does. Keep their Git configuration and environment apart from the developer's, and never stage or commit in the working checkout from a test. Give server tests their own saved-reviews directory and a free loopback port, as `src/server/server.test.ts` does. In teardown, close servers, event streams, watchers, and child processes, and remove only the temporary directories the test created. Leave the files under `docs/syntax-sample/` as they are: they are rendering samples, not prose.

## Commit & Pull Request Guidelines

Git history mixes lightweight descriptions with Conventional Commit prefixes—follow the pattern where it clarifies intent: `fix: guard empty diff (#123)` or `feat(cli): add --port flag`. Keep commits focused, include context in the body, and reference issues with `#id` when relevant. Before opening a PR, ensure `pnpm check`, `pnpm test`, and `pnpm build` succeed locally. PRs should outline motivation, implementation notes, manual verification steps, and UI changes (attach refreshed `docs/images` assets or screenshots for web updates).

Do not edit `CHANGELOG.md` in feature or fix commits: every worktree adds lines at the top of its Unreleased section, so their merges conflict. Before a release, the [prerelease skill](.claude/skills/prerelease/SKILL.md) writes that section from the commits since the last tag and picks the version bump.

End the message of each commit that changes something users see (the CLI, server output, web UI, user docs, or the shipped `skills/gavel/` skill) with a `Changelog:` trailer on one line. It holds a suggested entry: one or two sentences, in the present tense, saying what a user can now do or what changed for them. Omit it for tests, CI, refactors, and TPPs. When a change breaks an existing caller, such as a removed or renamed command, flag, endpoint, or JSON field, put `!` just before the subject's colon, as in `feat(review.ts)!:`, and say in the trailer what the caller must change.

```text
feat(review.ts): rename and delete named reviews on a running server

Agents restarted the server to rename a review, which dropped every review's comments.

Changelog: `gavel review rename <name> <new-name>` and `gavel review delete <name>` rename or remove a named review without restarting the server.
```

Every commit an agent makes ends with trailers that say where it was approved and which session wrote it, in the same final paragraph as any `Changelog:` trailer:

```text
Approved-in: gavel <review name> at <approval time>
Session: claude <session id>
```

Write one `Approved-in:` line per gavel review the commit's diff came through, with that review's `approval.updatedAt` from `comment snapshot`; for approval given in chat, write `Approved-in: chat at <time>`. `Session:` is `claude $CLAUDE_CODE_SESSION_ID` or `codex $CODEX_THREAD_ID`, which `claude --resume` and `codex resume` open. A commit made without the user's approval carries only `Session:`. Check the trailers with `git interpret-trailers --parse`. They replace the `Reviewed-by:` trailer that older commits carry, which named the same person on every commit and pointed at no approval.

When adding or changing a feature, update any affected README, documentation, and agent skills in the same change.

## Reviews After Approval

Put changes made after an approval, such as a replay onto a newer `main` or a fix, into the approved review with `review update`, not into a separate review. The page then opens on the hunks that changed since the user's last comment, reply, or verdict; after a replay, those are the hunks that a conflict resolution, or an upstream edit to their context lines, changed. A review launched as `gavel <sha>` has no name and cannot be updated, so launch a commit that may change after approval as a named patch review, as the gavel skill's `references/reviews.md` "Stack existing commits" does; for an approved `gavel <sha>` review, put the conflict resolutions of a replay in a new named review. Those changes need no new verdict before the commit when a replay resolved no conflicts, when they change only prose or tests, or when a comment said exactly what to change and the diff does only that. Otherwise, commit only once a fresh snapshot shows `approval.approvedVersion` equal to `capture.version`, and ask the user to approve the new version: they read only the changed hunks. When you cannot tell which applies, ask the user whether they want to approve it or it can land without a verdict. Second-opinion passes after an approval also cover only the changes since the approved version, and only the batches they touch. When two review rounds patch the same kind of defect, stop and ask whether the design is wrong before writing a third patch.

## Tooling & Environment

Use `pnpm` for dependency management (avoid mixing with `npm` or `yarn`) and rely on the `mise.toml` pinned versions for local reproducibility. When performance is a concern, run `pnpm perf:*` scripts to benchmark diff rendering before merging significant parser or rendering changes.

## Plans (TPPs)

Technical Project Plans live in `_todo/` until they are finished, then move to `_done/` under the same name. Name a new plan `p<N>-YYYYMMDD-short-description.md`: `N` is its priority (1 high-impact work to start soon, 2 planned near-term work, 3 worthwhile but not imminent, 4 nice-to-have with no timeline), and the date is the day it was written. Its frontmatter carries a matching `priority: p<N>` line. To change a plan's priority, rename the file, update that line, and rewrite every link to the old name. Link to other plans by basename.

In plans, docs and code comments, name the items of a list instead of counting them ("the other blob-URL sites", not "the other three"), and name a step by what it does, not its number. A count or step number goes stale when an item is added or removed, and nothing flags it. A measured result or a limit is not such a count.

## Upstream PRs and Issues

Before examining or adopting upstream changes, read [UPSTREAM.md](UPSTREAM.md).
Use its version markers to identify new or changed items, and revisit decisions
when fork changes invalidate their reasons. Record each examined item's decision,
fork resolution, upstream marker, review date, fork baseline, and implementation
or verification evidence. Keep detailed comparisons in dated review records.
