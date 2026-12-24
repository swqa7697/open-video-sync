---
name: review-comments-fix
description: Triage or fix Greptile and CodeRabbit comments on a specified or current Open Video Sync PR. Verify findings against the latest code and validate local fixes. Use topic-pr for the complete PR and CI cycle.
---

# Review comments for Open Video Sync

## Identify the review

1. Read `AGENTS.md`. Inspect branch, HEAD, upstream and all staged, unstaged and
   untracked changes. Verify `origin` and authenticated GitHub access to
   `swqa7697/open-video-sync`.
2. Use the requested URL or number, otherwise resolve the current branch's
   unique open PR. Check the base, head repository, branch, SHA and open state.
   Report the target. Resolve ambiguous matches before editing.
3. Compare the checkout with the published head. Inspect any ahead-only changes
   for unpublished fixes. Isolate a mismatched checkout safely or report the
   blocker. Never move user work or edit an integration branch for ordinary
   review findings.

Triage alone stays read-only. Standalone fixes stay local by default. Within
`topic-pr`, take the URL, expected head, providers and earlier findings from the
caller. Return validated edits for one publication step. Never duplicate a push,
reply, resolution or review request.

## Investigate and fix

1. Follow the [feedback procedure](references/feedback.md) for Greptile's
   filters, CodeRabbit detection, complete retrieval and decisions. Cover both
   when active unless the user limited the scope. Read maintainer replies for
   context. Include human requests when asked.
2. Apply the [engineering procedure](references/engineering.md) to confirmed
   defects. Trace both sides of affected OVS contracts, group by root cause, fix
   and run the applicable checks. Leave release versions alone. With no
   actionable feedback, leave the tree unchanged.
3. Read back the diff. Fetch the PR head, updated summaries, reviews and threads
   again. Reconcile movement and late feedback before claiming coverage.
   Standalone work need not wait for another review round.
4. Report the URL, reviewed SHA, linked findings, decisions, evidence, changes,
   checks and blockers. Distinguish local fixes, published commits and actual
   thread state. Flag any missing pages or unverified provider coverage.
