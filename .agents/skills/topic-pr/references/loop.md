# CI and review loop

Use the verified repository, PR number, base and head SHAs from the
[PR procedure](pr.md). Start from live state on resume. Carry the finding
inventory across rounds. The publication steps below apply to topics. For a
release, follow the narrower [release procedure](../../release-pr/SKILL.md) for
CI modes, version approval and writes to `dev`.

## 1. Determine what must finish

Read `.github/workflows/ci.yaml`, `scripts/ci/plan.go`, applicable branch rules
and the
[reviewer filters and feedback procedure](../../review-comments-fix/references/feedback.md).
Re-evaluate the base, title, draft, author, labels, paths and incremental review
range after changes. Classify each check and provider independently as expected,
explicitly excluded, absent by verified policy or unknown. Account for hosted
settings and actual activity.

Set `sha` to the live PR head. Inspect the complete rollup, checks, statuses,
workflow attempts, summaries, reviews and threads. Resolve `run_id` from the
matching Actions run.

```bash
gh pr view "$number" --repo "$repo" \
  --json state,baseRefName,baseRefOid,headRefName,headRefOid,headRepository,headRepositoryOwner,isDraft,author,title,labels,statusCheckRollup
gh pr checks "$number" --repo "$repo" --json name,state,bucket,link,workflow,event
gh api --method GET --paginate "repos/$repo/commits/$sha/check-runs?per_page=100"
gh api --method GET --paginate "repos/$repo/commits/$sha/statuses?per_page=100"
gh run view "$run_id" --repo "$repo" --json headSha,event,status,conclusion,attempt,jobs,url
```

Distinguish pending or failing checks from API access errors on nonzero exit.
Verify the workflow, app, PR, head, base and latest attempt. Account for the
synthetic merge commit whose parents are the event's base and source. A newer
pending attempt supersedes an earlier success.

- **CI** runs on `pull_request` into `dev` or `main` without trigger filters.
  Older runs can be cancelled. Check `Select validation mode` in `plan` and
  require `CI / CI result`. Topic PRs can use `partial` or `full`. For `partial`,
  verify the selected checks against the PR diff. For `full`, verify install,
  static, unit, race, all browser shards, image, proxy, tracked-file verification,
  `make ci-finish` and the full record. Also require applicable external checks.
  Missing, cancelled, timed-out, failed and unexpectedly skipped required jobs
  block completion.
- **Greptile** is configured for eligible topics. Correlate the app check,
  commit-bound reviews and latest summary's reviewed-commit link where
  available. Re-fetch edited comments by ID. A confidence score, timestamp,
  mention or older addressed marker cannot cover a new SHA. Inspect inline
  findings even on a favorable summary. Verify the latest round completed on
  this head before counting the review as complete.
- **CodeRabbit** applies when supported by repository or hosted evidence.
  Inspect app checks, legacy statuses, reviews, progress and skip messages.
  Check branch rules and incremental coverage. A walkthrough alone cannot verify
  a pending round.
- **Exclusions** apply independently. Record the evidence for a skip, complete
  CI and process any existing feedback. Never wait for an excluded provider or
  require an unconfigured second reviewer. Distinguish an unknown configuration
  from a missing result for an expected provider. Report both as unverified.
  A required check still blocks completion if a review filter prevents it
  from running.

## 2. Wait and collect

Poll pending work about every 30 seconds. Update the user during active work.
Allow about two minutes for registration, then investigate missing triggers,
runner queues, permissions and app status. Reassess a running review after
about twenty minutes. Account for each CI job's configured timeout
separately from queue time. Respect user deadlines and rate limits. Track
elapsed time across polls. Keep waiting while work progresses. Report a
confirmed missing trigger or outage after finishing independent work.

Recheck PR identity and refs on every poll. Stop writes on closure, merge or
retargeting. Inspect unexpected commits and reconcile without overwriting work.
A changed base invalidates stale merge evidence. Refresh the diff and restart on
the new pair.

Investigate failures while other signals run. Inspect
`gh run view "$run_id" --repo "$repo" --log-failed` and any relevant artifacts.
Diagnose CI failures even with no bot comments. Collect feedback even if a
provider was skipped or timed out. Let active attempts finish where possible
before batching fixes. Do not change review settings, post bot commands or
create empty commits to trigger a run.

## 3. Repair, publish and repeat

1. For topic review findings announce `review-comments-fix` and read
   [review-comments-fix](../../review-comments-fix/SKILL.md). Supply the URL,
   expected head, providers and earlier findings. Apply the
   [engineering procedure](../../review-comments-fix/references/engineering.md)
   to CI failures and confirmed defects. Merge duplicate causes across CI and
   both providers while retaining evidence for every finding.
2. Validate the batch with the OVS project checks. Verify the open PR and
   unchanged remote refs again. Publish only the reviewed changes using the
   engineering procedure. No change means no commit or push. Keep version
   decisions separate. Retry only a demonstrated transient failure and verify
   the result.
3. Verify the published SHA. Reconcile each finding against published code per
   the [feedback procedure](../../review-comments-fix/references/feedback.md).
   Leave blocked items open. Recompute [PR metadata and labels](pr.md) from the
   whole published diff.
4. **Every push restarts step 1 on the new SHA**, including a CI-only repair.
   Without a push, re-fetch checks, attempts, threads, reviews and edited
   summaries after reconciliation or metadata changes. Wait for any new attempts
   and process late findings.

## 4. Finish on evidence

Require stable published refs, passing applicable CI, completed reviews from all
expected providers, no active attempts, complete retrieval and no outstanding
actionable issues. A missing expected follow-up remains unverified even if the
previous head passed. Distinguish verified corrections, false positives,
exclusions and actual thread state.

Continue useful repairs while progress is possible. For a concrete blocker,
report the PR and run links, reviewed and published SHAs, coverage, fixes,
remaining issues, attempts and the specific missing prerequisite. Preserve
progress and resume from the actual PR.
