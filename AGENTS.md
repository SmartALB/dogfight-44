# Feature workflow

Before editing a feature, read `CONTRIBUTING.md` and check `git status -sb`.
Fetch `origin develop` and create the feature branch from the freshly fetched
`origin/develop`, never from `main`, the current checkout or a stale local
`develop`. Verify that `HEAD` equals `origin/develop` before the first edit
on a new branch. Use a separate worktree if needed; preserve existing work.

Push only the feature branch. Explicitly use `gh pr create --base develop`
and verify the PR base. Check the linked issue for the verified nsite preview.
