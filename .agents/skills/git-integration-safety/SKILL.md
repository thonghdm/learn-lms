---
name: git-integration-safety
description: Use before, during, and after Gate 6 branch integration, migration-chain reconciliation, or release-candidate tagging to protect frozen branches, main, staging, and AI-excluded scope.
---

# Git Integration Safety

Use alongside `code-review` and `verification-before-completion` when integrating Gate 1–5 branches into a Gate 6 candidate branch.

## Mandatory Checks

1. **Frozen & Protected Branch Guard:** Verify `main`, `staging`, `integration/lms-all-flows`, and frozen gate branches (`feat/gate-1-access-hr-scope-m19`, `feat/gate-2-storage-integrity-recovery`, `feat/gate-3-learning-data-integrity`, `feat/gate-4-offline-attendance-completion`, `feat/gate-5-reporting-operations`) are never modified, rebased, or force-pushed.
2. **Candidate Branch Isolation:** Create a dedicated Gate 6 integration branch (e.g., `feat/gate-6-integration`) from the approved base SHA; record exact baseline SHAs of all source branches before merging.
3. **Working Tree & Untracked File Audit:** Confirm `git status --short` has no accidental edits, leaked `.env` files, or unapproved artifacts; account explicitly for pre-existing untracked directories (e.g., `backend/uploads/`).
4. **Migration Chain & History Integrity:** Verify `backend/prisma/migrations/` contains no edited applied migrations, no duplicate/conflicting timestamps, and linear `migration_lock.toml` consistency after merge.
5. **AI & Out-of-Scope Exclusion:** Verify `git diff <base>..HEAD` introduces no unapproved AI-related LMS changes (`FL-26`, `M26`) or unintended edits to unrelated modules.
6. **Remote SHA Reconciliation:** Before reporting ready for review, compare `git rev-parse HEAD` against `git ls-remote origin refs/heads/<candidate-branch>` (non-force push only when authorized).

## Practical Test Procedures

1. Snapshot branch SHAs and worktree state:
   ```powershell
   git status --short
   git worktree list
   git show-ref --heads --remotes
   ```
2. Verify frozen branches have not moved from their documented SHAs (e.g., Gate 4 frozen commit `24f2989d42abc5a0fd94b8ac5904afebc429f0b3` / doc commit `ed4382e`).
3. After integrating branches onto the Gate 6 candidate branch, inspect the full diff and migration order:
   ```powershell
   git log --oneline --graph -n 20
   git diff --stat <base-sha>..HEAD
   git diff --name-only <base-sha>..HEAD -- backend/prisma/migrations/
   ```
4. Verify no secrets or `.env` files are staged or tracked:
   ```powershell
   git ls-files | Select-String -Pattern "\.env($|\.)"
   ```
5. Confirm remote parity after authorized push (never `--force` / `--force-with-lease` on shared/frozen branches):
   ```powershell
   git rev-parse HEAD
   git ls-remote origin refs/heads/<candidate-branch>
   ```

## Evidence Requirements

- Exact `git rev-parse HEAD` SHA of the tested Gate 6 candidate and every merged source branch SHA.
- Output of `git status --short` and `git diff --stat <base>..HEAD`.
- Confirmation that `backend/prisma/migrations/` has only append-only new migrations (zero edits to previously applied SQL).
- Matching local `HEAD` and `git ls-remote` SHA if pushed.

## Failure Criteria

- Any commit, amend, reset, or force-push on `main`, `staging`, or a frozen Gate 1–5 branch.
- Any modification to an already-applied Prisma migration file.
- Unexplained dirty working tree, tracked secret/env file, or unapproved AI feature (`FL-26` / `M26`) diff.
- Verification evidence collected on an older SHA than the final candidate `HEAD`.

## Safety Boundaries

- **Never** run `git push --force`, `git reset --hard` on shared branches, or auto-merge to `main` without explicit owner approval.
- **Never** commit `backend/uploads/`, `.env`, credentials, or database dumps.
- **Stop immediately** if a merge conflict touches `schema.prisma`, `migration.sql`, or RBAC/completion invariants without clear resolution.
