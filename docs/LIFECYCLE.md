# Ticket and branch lifecycle

Use `feat/93-cockpit-position`, `fix/146-ground-stance` or `bugfix/123-description`
to associate a branch with an issue. For a branch without a number, put
`Closes #123` on its own line in the PR to `develop`. Use one line per issue.
Do not repeat closing keywords in commit messages or the release PR to `main`:
GitHub could close the issue before deployment.

The default-branch **Ticket and branch lifecycle** workflow reconciles repository
state on CI requests/completions, after preview runs, and daily. Manual dispatch
defaults to reporting only. Only the three lifecycle labels are managed.

- `in-progress`: numbered topic branch without a verified preview of its current head.
- `in-preview`: the preview bot has posted the versioned URL for that head.
- `in-beta`: the merged PR is included in a successful `develop` nsite deployment.
  The issue stays open. Use a merge commit to promote `develop` to `main`.
- Closed: a successful `main` push includes the merge and has successful Pages,
  nsite and release jobs and a published version tag on that commit. The bot
  comments with the version and game URL, then removes the lifecycle label.
  Reopened issues require another merge. An active topic branch takes precedence.

The workflow retires only same-repository topic branches with a merged PR to
`develop` or `main`, an unchanged head included in that merge, no open PR using
the branch and no protection. A Git lease guards against concurrent pushes.
Squash/rebased heads without ancestry proof are retained. The generic GitHub
auto-delete switch is not needed. Preview retirement remains a separate workflow.

## Local clone

`python3 .github/cleanup-local.py` reports local candidates; `--apply` removes
only branches matching a merged PR head that is no longer on the remote. It
checks the upstream and target history, skips worktrees, uses `git branch -d`
and prunes matching stale tracking refs. It never removes worktrees.

An optional **copy** of this script installed as an executable `post-merge`
hook runs on non-squash merges into `main` and `develop`. It needs `gh` access
and does not run code from the newly checked-out tree. Do not overwrite
existing hooks. A plain `git fetch` does not invoke it.
