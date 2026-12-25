# OVS version review and recovery

## Establish coverage

Only plan a new bump after the open same-repository `dev` to `main` PR passes
the full hosted gate in [release-pr](../SKILL.md). For a resumed release first
inspect what already reached GitHub. Recheck the root `Makefile`,
`scripts/release/`, `scripts/internal/versions/` and
`scripts/internal/releaseinfo/` at the candidate revision before using a recipe.

1. Compare `versions.toml` at fetched `origin/main` and `origin/dev` with
   staged, working and any retained local release values. Inspect both
   `git diff --cached` and `git diff`. Preserve staged-only work. Resolve
   discrepancies before writing. Compare with the most recent published date tag
   too if it predates main.
2. Root `versions.toml` is the sole registry. Preserve `[versions]` order,
   currently `sync`, `web`, `helper`. Use stable numeric `MAJOR.MINOR.PATCH`
   values without prefixes, suffixes or leading zeroes. Private packages omit
   versions. `scripts/versions.mjs` supplies builds. Leave generated metadata
   alone.
3. Review the full `origin/main...origin/dev` diff. Map Go server, schema and
   transport to `sync`, Vue UI, adapters and synchronization to `web`, and
   userscript and bridge to `helper`. Trace shared contracts and build changes
   to shipped behavior. A web-only or helper-only release needs no automatic
   sync increase. Paths, labels, commit prefixes, tests, documentation,
   formatting, behavior-preserving refactors and tooling alone do not establish
   a bump.
4. From the base select the smallest appropriate increase for each affected
   module. Choose patch for compatible fixes or maintenance, minor for
   compatible capabilities and major for incompatible supported contracts,
   protocols, configuration or upgrades. Reset lower components. For a pre-1.0
   module normally use minor for incompatible development changes. Reserve 1.0
   for an intentional stable release with its gates met.
5. Compare every required level against committed and pending transitions.
   Preserve sufficient increases. Explain partial coverage and propose any
   missing corrections together. Flag decreases, malformed or missing entries,
   conflicting pending values and unjustified increases. Never silently reduce a
   published version or bump once per fix.

## Prepare one review package

Use exactly this table structure in both the approval package and PR. Replace
the illustrative numbers. Show every module in registry order from the release
baseline to the final target across the whole PR. Bold every cell only in
increased rows. Put committed and pending intermediate values, evidence and
rationale in prose or bullets outside the table.

| Module     | Previous Version | New Version |
| ---------- | ---------------- | ----------- |
| **sync**   | **1.0.0**        | **1.1.0**   |
| web        | 1.0.0            | 1.0.0       |
| **helper** | **1.0.0**        | **1.0.1**   |

For a new bump preview the entire proposed release-file diff without changing
the user's checkout. Include any existing intended pending edits. For
`CHANGELOG.md` retain an empty `[Unreleased]` section and prepare the newest
date-only `## [YYYY-MM-DD]` section with a unique valid date and at least one
real bullet. Follow Keep a Changelog, preserve spacing, and describe final
user-visible behavior since the previous published release. Avoid duplicate
sections on resume. Keep development-only migration details separate. The
corresponding tag is `vYYYY-MM-DD`.

Use the exact single-line subject
`release open-video-sync: <module> X.Y.Z | <module> X.Y.Z` as the final title.
Include **only** increases relative to the release commit's parent in manifest
order, without a body, prefix on the numbers or trailing separator. For one
increase use one entry. A later CI fix does not replace this title. For an
unchanged release without a version commit use
`release open-video-sync: <summary>`.

Validate the proposed snapshot in isolation and identify exactly what was
checked. Keep data separate from live deployments. When only release metadata
differs from the fully validated direct parent on the same base, inspect the
complete diff and metadata, run `git diff --check`, `make check` and
`make image image-smoke`, and identify reused evidence. Otherwise follow the
[project checks](../../review-comments-fix/references/engineering.md) including
browser, image and proxy validation for implementation changes. Report missing
prerequisites, skipped checks and known failures.

Present the source and base SHAs, table, reasons, release-file diff, full CI
links, local results, title and body, exact bump commands, files to stage,
subject and push destination. **Ask for explicit approval of the concrete bump
and `make release-commit YES=1` together. Wait for the reply.** A workflow
invocation, silence, timeout or confirmation flag alone never approves a
version. Reuse approval of the same package. Skip the question when no new
version action remains.

## Apply the approved plan once

1. Re-fetch both refs and verify the open PR, attached local `dev`, HEAD
   matching `origin/dev`, working and staged changes, tool behavior and
   approval. On movement re-evaluate CI and the range. Renew approval if the
   concrete package changes. Never mix unrelated tracked, staged or untracked
   content into the release.
2. From root use `make bump-major MODULE=web`, `make bump-minor MODULE=web` or
   `make bump-patch MODULE=web`, substituting the selected `sync`, `web` or
   `helper` each time. Specify `MODULE` explicitly because it defaults to
   `sync`. Each dev-only command changes one key in `versions.toml`, resets
   lower components and refuses to bump an already modified key again. No Git
   writes or changelog rollover occur. Check each result before the next call.
   Reuse matching pending values.
3. Apply the reviewed changelog once. Compare
   `git diff HEAD -- versions.toml CHANGELOG.md` to the approved preview.
   Revalidate changed content. Require at least one increase and no decreases.
   Resolve conflicts or unexpected output before continuing.
4. Run `make release-commit YES=1` once from root. The target verifies branch
   alignment, rejects unrelated tracked or staged changes, previews and rechecks
   the plan, stages `versions.toml` plus tracked `CHANGELOG.md` when present,
   commits the exact subject and pushes to `origin/dev` without tags. Do not add
   a second push or bypass failed guards.
5. Inspect local and remote state on any failure. A failed commit can leave
   staged files. A failed push retains the local commit. Verify its parent
   equals the current remote tip, contents and approval, then retry only the
   outstanding branch push without force or tags. If approval is missing,
   present just the outstanding action with its evidence. Never recreate a
   published commit. Resume [release-pr](../SKILL.md) at PR update and final CI
   verification.
