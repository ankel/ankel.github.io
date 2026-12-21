# Repository Agent Guidelines (`ankel.github.io`)

These guidelines apply across the entire repository (`apps/`, `blog/`, and `.github/`).

## Git Commit & Push Policy
- **Commits allowed at green milestones**: You may create local git commits when reaching a meaningful milestone, provided all relevant unit tests and checks pass (green).
- **Rebase or fast-forward before merging**: When syncing a branch or integrating upstream changes (e.g., `main`), try fast-forward (`git merge --ff-only` / `git pull --ff-only`) or rebase (`git rebase`) first to keep history linear before falling back to a merge commit.
- **No pushing without explicit approval**: Never run `git push` (or otherwise publish branches/tags to a remote) until the user explicitly approves pushing.

## Testing Philosophy
- **Test behavior, not literals**: Focus unit tests on high-value behavioral logic, domain invariants, state transitions, edge cases, error/corruption handling, and backward-compatible migrations.
- **Avoid brittle change-detection tests**: Do not write tests that merely mirror static constants, balance tables, config literals, or exact UI copy—those break on intentional tuning without catching real bugs.

## Subdirectory Guidelines
- When working on web applications under `apps/`, follow [apps/AGENTS.md](apps/AGENTS.md).
