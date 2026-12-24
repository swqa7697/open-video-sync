---
name: release-pr
description: Prepare or resume the same-repository Open Video Sync release PR from dev to main. Open before bumping, repair and verify hosted CI, obtain approval for the concrete version package, publish with Make and verify final CI. Excludes topic PRs, merging, tagging and deployment.
---

# Prepare an Open Video Sync release PR

Read [AGENTS.md](../../../AGENTS.md),
[CONTRIBUTING.md](../../../CONTRIBUTING.md), [README.md](../../../README.md) and
the [PR procedure](../topic-pr/references/pr.md). Work from the OVS root with
authenticated GitHub access.

Invoking `release-pr` authorizes opening, reusing and updating the release PR
and staging, committing and pushing reviewed CI repairs on `dev` for that open
PR. This applies before and after the approved release commit. Do not ask again
about those Git actions or fix messages. The **first planned approval pause is
the concrete version bump and release commit**. Continue through CI, repairs and
preparation until then unless a concrete blocker prevents further authorized
progress.

## 1. Open or reuse the PR before any new bump

1. Fetch `origin` and resolve the exact `origin/main` base and `origin/dev`
   source. Verify both belong to `swqa7697/open-video-sync`. Reject forks, other
   branch pairs, missing refs and an empty release range. Record the SHAs,
   non-merge log and full three-dot diff. Check for main-only changes. Read the
   manifest, Makefile, release scripts, CI, docs, migrations and affected
   contracts at the relevant revisions.
2. Inspect the checkout and any existing release files or commits. For local
   changes require attached `dev` at the fetched source with no unrelated
   tracked or staged changes. Preserve pending work and handle retained commits
   as described in [version review and recovery](references/versions.md). Never
   switch, stash, reset or discard work automatically. On a different checkout
   complete read-only analysis and identify what blocks preparation.
3. Find the matching open PR with `isCrossRepository` false. Reuse it even if
   already prepared. For a new unprepared PR use
   `WIP: prepare open-video-sync release` and the `release` label at creation.
   Include the source and base SHAs, implemented changes, known gates, actual
   validation and pending version decision and CI. Preserve an existing final
   title and version history when resuming. Ensure `release` is present on
   reuse. Never infer module labels for a release.
4. Read back the open PR, refs and label. Report the URL and continue
   immediately. Check
   [reviewer policy](../review-comments-fix/references/feedback.md). Greptile
   excludes `release` and ignores `WIP` and `release open-video-sync`. Verify
   the exclusion and inspect any actual feedback, other configured reviewers and
   required checks. Never seek a second automatic review by removing the label.
   Ordinary review fixes must reach `dev` through a topic PR.

## 2. Require hosted CI for the current source and base

Use the [CI and review loop](../topic-pr/references/loop.md) for check
retrieval, polling, freshness and diagnosis. Apply the release rules here for
writes and validation modes. Check `.github/workflows/ci.yaml` and
`scripts/ci/`. Verify the latest `pull_request` attempt for this PR, workflow
and exact test merge. A local pass, unrelated push, old success or empty check
list cannot satisfy the gate.

| Stage                                                          | Evidence required from `CI / validate`                                                                            |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Before choosing or applying a new bump, and after code repairs | Successful `full` mode on the current source and base, including all full steps, validation summary and artifact. |
| Final isolated release commit, including a resumed release     | Successful `full` or verified `release` mode with matching direct-parent full evidence.                           |
| No version change                                              | Successful current full validation. No empty release marker.                                                      |

Read the `Select validation mode` log. The label never selects reduced CI. In
`release` mode verify all of the following.

- The head is a single-parent commit modifying only regular `versions.toml` and
  optionally the existing regular `CHANGELOG.md`. The increase, exact message,
  merged versions, dated notes and whitespace pass `make ci-plan`.
- The latest matching direct-parent full run succeeded for this repository, PR,
  base and workflow. The classifier checks the `full-ci-<run>-<attempt>`
  artifact, digest, recorded identities and attempt. A release-mode run supplies
  no reusable full record. Missing, expired or mismatched evidence or lookup
  failure requires full validation. Invalid release metadata can fail planning.
- Checkout, Go setup and planning run. Full-only setup, install, tests, image,
  proxy, tracked-output checks, `make ci-finish` and new full artifact upload
  are expected to be skipped. Record both run links and distinguish executed
  from reused checks. Re-fetch both tips independently because release mode
  skips the finish step.

Require all other applicable checks. Recheck the PR after every run. A changed
base needs fresh full validation. A moved source needs a new diff review and
current CI. Never rely solely on the pre-bump run for final verification.

### Repair failures and keep going

Follow the
[engineering procedure](../review-comments-fix/references/engineering.md).
Inspect failed logs and artifacts, separate independent causes from symptoms,
reproduce, classify each cause, repair the responsible layer and verify the
regression and affected CI commands. Report the evidence, diff, results and
limits. For a proven transient incident, verify an authorized rerun.

Recheck the open same-repository PR and both tips. Group validated repairs for
the attempt into one scoped Conventional Commit. Push only to `origin/dev`
without force or tags. Exclude unrelated work, new version bumps and pre-bump
dated notes. Never use the release commit target for fixes. Check local and
remote history after errors. Resume only the missing action.

After each push verify the PR head and restart the gate. Continue productive
repairs until success or a specific blocker. Report any blocker with attempts,
run links and required action. Keep approved versions through later repairs.
Correct CI-related metadata within those targets and refresh release notes and
rationale as needed. A different version target requires a revised approval
package.

## 3. Prepare the decision and publish once

After full CI passes, follow
[version review and recovery](references/versions.md) on the final range
including fixes. Present the exact package and wait for explicit approval before
applying a new bump and running `make release-commit YES=1`. Reuse unchanged
approval. When resuming an already published bump, check its full-range coverage
and final CI without incrementing again. No bump needed means no version commit
or redundant approval.

Prepare the final title and body for the **same PR**. Preserve concurrent manual
and bot edits. Include the following in the review package and update actual
validation as work progresses.

- The exact version table, separate rationale and bullet lists of highlights and
  user-visible changes since the previous published release.
- Operator instructions for changed configuration, dependencies, ordered
  migrations, schema compatibility and fresh installs versus upgrades. Cover
  stopped-service copies of all `/data` including SQLite sidecars when relevant.
- Reviewed source and base SHAs, repair summary, local results, hosted links and
  validation mode. Show pending checks and unmet acceptance gates in a
  checklist. Include a compact or collapsed list of published commits.
- Carry accepted live-platform and network checks forward from the previous
  release PR. Record explicit confirmation as user-confirmed acceptance. Repeat
  only checks affected by a changed integration contract or identified
  regression. Missing volatile `.misc/` evidence or a version change alone does
  not reopen acceptance. Distinguish Bilibili control, state, danmaku and
  session isolation from offline tests and iframe playback.

## 4. Verify the published release candidate

Fetch and compare published files, subject, parent, full diff and both tips to
the approved package. Update the same PR with the final title and body, marking
fresh CI pending. If the PR closed or changed identity, reconcile before
writing. A metadata error does not require a new commit.

Return to the hosted gate for the actual final head, including any further
repairs. After success update the validation links and read back the refs,
label, title, body, versions and checks. Report URL, base, release commit if
any, final head, module changes, CI mode and run links, reviewer coverage,
operator notes and remaining product gates. Stop before merge,
`make release-tag`, deployment or publication. OVS has no automatic publication
workflow.
