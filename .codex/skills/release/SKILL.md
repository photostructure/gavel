---
name: release
description: Prepare and stage a release of @photostructure/gavel through the repository's GitHub Actions workflows, then report the npm approval step. Use when asked to cut or publish a CLI release.
metadata:
  internal: true
---

# PhotoStructure gavel releases

Read [RELEASE.md](../../../RELEASE.md) first: it describes the workflows, the npm approval,
and recovery from each failure. Also inspect `package.json` and the current workflow files.
Publish only `@photostructure/gavel`, never an unscoped package (`difit` is upstream's, and
`gavel` is Apiary's unrelated HTTP validator).

## Prepare

- Write the release notes in `CHANGELOG.md` by following
  `.claude/skills/prerelease/SKILL.md`.
- Run the project's check, format, knip, test and build commands, plus the package
  acceptance procedure in `scripts/release-package.mjs`.
- Confirm that the intended source is committed and that the GitHub Actions checks
  passed on that source.
- Obtain explicit authorization for any push, merge, tag or publication that the
  current session has not already authorized. Review comments, a quiet viewer, and
  missing CI results are not approval.

## Stage through GitHub Actions

Dispatch `build.yml` (**Build & Prepare Release**) from `main`. It has no inputs: the bump
comes from the Unreleased heading. It starts `publish.yaml` (**Stage npm Release**) at the
new tag. Do not replace `publish.yaml` with direct `npm publish`, create a GitHub release
before approval, or retag a release.

`build.yml` needs the maintainer-configured signing secrets `SSH_SIGNING_KEY`,
`GIT_USER_NAME` and `GIT_USER_EMAIL`, and never an npm token. If a maintainer explicitly
chooses to sign locally instead:

1. Run every check under Prepare.
2. Stamp `CHANGELOG.md` as `build.yml` does: rename the Unreleased heading to
   `## [X.Y.Z] - <UTC date>`, add an empty `## [Unreleased]` above it, and add the
   `[X.Y.Z]: <tag's release URL>` link definition.
3. Sign the exact tested release commit and annotated `v<version>` tag, and push only the
   authorized refs.
4. Dispatch `publish.yaml` at that exact tag.

### A brand-new npm package

It has no Trusted Publisher settings, so the `stage` job fails with E401 until an
authenticated workstation stage creates the package:

1. Stage a one-file throwaway tarball whose version differs from the release, such as
   `0.0.1-bootstrap.0`, with
   `npm stage publish <tarball> --ignore-scripts --access public --tag bootstrap`.
   Explain that this creates npm's `0.0.0-stage` placeholder and does not make the staged
   payload public.
2. Have the maintainer run
   `npm trust github @photostructure/gavel --repo photostructure/gavel --file publish.yaml --allow-stage-publish --yes`,
   which needs 2FA.
3. Use **Re-run failed jobs** on the failed **Stage npm Release** run within a day, before
   its `npm-package-vX.Y.Z` artifact expires. It stages the release beside the throwaway.
4. Have the maintainer approve only the release.
5. Once npm serves the release version, and not before, have the maintainer reject the
   throwaway with `npm stage reject <stage-id>` (`npm stage list` shows the ID), which needs
   2FA. Rejecting the only stage of a package with no published version made the registry
   return 404 for the package.

## Approve and record

Wait for **Build & Prepare Release** to finish, then for the `stage` job of the
tag-bound **Stage npm Release** run. npm takes 5 to 20 minutes to validate the staged
package. The maintainer inspects it and approves it through npm with 2FA: report the stage
identifier and approval link npm returned. Staging alone is not a public release and does
not make `npx @photostructure/gavel` available.

After approval, wait for the tag's **Publish GitHub Release after npm approval** run to
finish, then confirm that the GitHub release exists, is immutable, and has the version's
`CHANGELOG.md` section at the top of its notes. If a run fails, follow RELEASE.md's
"Recover from a failed release"; do not start a new release unless it says to.

Report the npm version, GitHub release URL and any remaining unverified checks in
the user's language.
