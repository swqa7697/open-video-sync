# OVS pull requests

## Verify repository, refs and authority

Read `AGENTS.md`, inspect `git status --short --branch`, upstream and HEAD, and
verify the remote without exposing credentials. Use authenticated GitHub access
and set `repo=swqa7697/open-video-sync` after confirming `origin`. Use explicit
repositories on GitHub commands. Equivalent authenticated APIs are fine.

A requested full PR workflow covers its necessary scoped Git operations,
including reviewed fixes. Respect narrower user instructions and the separate
release approval. Never force-push, reset, stash, merge, tag, deploy, change
review settings or send unrelated messages. Ordinary development goes through a
topic branch into `dev`. Only same-repository `dev` may target `main`. Only
reviewed CI repairs and the approved release commit for an open release PR may
go directly to `dev`. Never write directly to `main`.

1. Fetch the intended refs and verify both repositories and branches. A missing
   base is a blocker. Never create an integration branch implicitly. For a fork
   topic verify its head owner, repository and push destination separately.
   Reject fork releases.
2. Inspect all unpublished commits and local changes. For a topic, include
   uncommitted edits only when they belong to the requested PR. Review,
   validate and commit those edits using the
   [engineering procedure](../../review-comments-fix/references/engineering.md).
   Publish an intended missing or ahead-only branch with a normal push to the
   verified head remote. If behind, fast-forward a clean topic checkout only
   when safe and authorized. Reconcile divergence without overwriting work.
   Follow `release-pr` for stricter `dev` alignment.
3. Record immutable `base_sha` and `head_sha`. Inspect
   `git log --no-merges --oneline "$base_sha..$head_sha"`,
   `git diff "$base_sha...$head_sha"` and
   `git diff --name-status --no-renames "$base_sha...$head_sha"`. Include both
   sides of moves and deletions. Stop on an empty proposal. Refresh refs before
   writing.
4. Follow any PR template and the calling workflow's required fields. Separate
   observed local and hosted validation, known gaps and skipped checks. Exclude
   credentials, raw diagnostics and internal iteration history.

## Select labels from the whole PR

| Version unit | Owned paths      | Label    |
| ------------ | ---------------- | -------- |
| `sync`       | `modules/sync`   | `sync`   |
| `web`        | `modules/web`    | `web`    |
| `helper`     | `modules/helper` | `helper` |

- For topics, apply labels for affected modules across the whole PR, including
  later repairs. Check `versions.toml` and follow shared changes to their
  consumers. A change to helper exports used by the web player can affect both
  `helper` and `web`. Embedding the web build alone does not imply a server
  change. Never infer all modules from a root file or invent labels for
  `scripts`, `deploy` or `specs`.
- A release gets only `release` automatically. Include it when opening the PR
  and restore it on reuse. Never add a review-control label to an ordinary topic
  to skip checks.
- Preserve manual labels and explicitly requested additions. Recompute after
  each push, add missing automatic labels and report stale or ambiguous ones.
  Remove only with authorization.
- List all labels with
  `gh api --method GET --paginate "repos/$repo/labels?per_page=100"`. Check
  actual names and colors. During a requested PR workflow create missing
  automatic labels as needed.

| Kind    | Color     | Creation command                                         |
| ------- | --------- | -------------------------------------------------------- |
| Module  | `#bfd4f2` | `gh label create "$label" --repo "$repo" --color bfd4f2` |
| Release | `#0e8a16` | `gh label create release --repo "$repo" --color 0e8a16`  |

Re-list on a race or uncertain result. Report permission failures and
conflicting colors. Preserve existing definitions unless explicitly authorized
to change them. Resolve missing manual labels separately.

## Create, update and read back

Use the verified `base` and bare source `branch` when listing. Check all pages
if needed. Match open state, base, exact head owner, repository, branch and SHA.
Reuse the matching PR. Resolve ambiguity by URL and never retarget a different
PR. For creation use `head` equal to the branch or a supported fork's
owner-qualified branch. Set `title`, `number` and `body_file` from reviewed
values as available. Write Markdown with real newlines to a private disposable
file per session policy. Never evaluate untrusted text as shell input.

```bash
gh pr list --repo "$repo" --base "$base" --head "$branch" --state open \
  --json number,url,headRepository,headRepositoryOwner,headRefName,headRefOid,baseRefName
gh pr view "$number" --repo "$repo" \
  --json url,state,isDraft,isCrossRepository,author,title,body,labels,baseRefName,baseRefOid,headRepository,headRepositoryOwner,headRefName,headRefOid
```

Choose one write only when needed. Recheck for an existing PR immediately before
creation. Initialize the Bash array `label_args=()` and append
`label_args+=(--label "$label")` per selected label. Set draft only if
requested.

```bash
gh pr create --repo "$repo" --base "$base" --head "$head" --title "$title" \
  --body-file "$body_file" "${label_args[@]}"
```

Before editing, re-read the PR and merge concurrent changes. Preserve manual
text, checklists, bot sections, labels and draft state. Send only changed
fields. Use `--title "$title"` for an authored title update and repeat
`--add-label "$label"` for missing labels. For a body update use the complete
merged text.

```bash
gh pr edit "$number" --repo "$repo" --body-file "$body_file"
```

Read back the URL, state, repository pair, refs, SHAs, authored content and
labels. On timeout or ambiguous failure inspect GitHub before retrying. Report
metadata failures separately from publication. Remove disposable files when
practical.
