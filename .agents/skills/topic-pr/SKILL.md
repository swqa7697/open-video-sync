---
name: topic-pr
description: Open or update an Open Video Sync PR from any topic or feature branch into dev. Wait for CI, Greptile and any applicable CodeRabbit review, fix findings, push and refresh the PR. Excludes dev to main releases.
---

# Topic PR for Open Video Sync

Run from the OVS root. Read `AGENTS.md`, `CONTRIBUTING.md` and the
[PR procedure](references/pr.md). Use the requested or current topic branch
regardless of prefix. Reject detached HEAD, integration branches and release
sources. Target `dev` only. Leave versions and release preparation to
`release-pr`.

1. **Verify the changes.** Inspect the full diff and all unpublished work
   against fetched `origin/dev`. Confirm the intended scope and run the
   [project checks](../review-comments-fix/references/engineering.md) for
   changes being published. Keep unrelated work out. Publish the intended topic
   branch if needed and verify its remote SHA.
2. **Create or reuse one PR.** Recompute module labels from the full published
   diff. Follow the repository template if present. Otherwise use a short scoped
   imperative title and describe the problem, changes, verification, risks and
   operator actions. Preserve existing manual and bot content. Read back the PR
   and announce its URL.
3. **Continue through review.** Follow the
   [CI and review loop](references/loop.md) for new and existing PRs. Require
   a successful `CI / CI result` for all selected jobs and independently check
   [Greptile filters and CodeRabbit activity](../review-comments-fix/references/feedback.md).
   Use `review-comments-fix` for review findings as directed in the loop. A CI
   failure alone also requires investigation. Every push starts a fresh round.
4. **Verify the result.** Recheck the head and base, final diff, title, labels
   and body. Update stale authored fields, read them back and re-enter the loop
   on new work. Keep the PR accurate even if verification is blocked. Report
   URL, labels, published and reviewed SHAs, CI links, each provider's coverage,
   fixes, evidence for dismissed claims and outstanding work. Stop before merge.

A metadata-only or assessment request stays within that scope. Do not start a
publication or repair cycle merely because someone asks about a PR.
