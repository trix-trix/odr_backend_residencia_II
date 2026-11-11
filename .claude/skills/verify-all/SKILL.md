---
name: verify-all
description: Run the repository's tests, type check and lint, then report which failures this change introduced. Use before declaring a behavior change done.
---

# Verify the whole workspace

Run from the repository root, in this order, and keep going after a failure so
the report covers all three:

1. `pnpm test`
2. `pnpm typecheck`
3. `pnpm lint`

Integration tests use the real PostgreSQL and Redis. If they fail to connect,
say so and suggest `docker compose up -d postgres redis` then `pnpm compose:env`
rather than reporting a test failure. Do not run two test suites at once: they
share the `residencia_test` database and the Redis test namespace.

`pnpm format:check` is not part of this run because Prettier is expected to
disagree with the generated shadcn code in `apps/web`; run it only when asked.

## Report

For each command give pass or fail, then for every failure state whether this
change introduced it. A failure is introduced when the failing file or test is
in `git status` or `git diff`, or imports something that is. Anything else is
pre-existing: say so and do not fix it unless asked. Do not use `git stash` or
`git checkout` to find out; ask first.

Never write "passing" for a command that did not run.
