# LESSONS - auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Specify/Design)

Corroborated across multiple features. Safe to apply as guidance.

_none_

## Candidates (under observation - do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-001 - Give each listed edge case its own test while building the route, schema-level ones included (a malformed path id must answer 400); here only the final validation caught the missing test.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `apps/api` · harmful: 0
- features: employee-climate-survey
- evidence: apps/api/test/climate-surveys.integration.test.ts:496 (apps/api)
- last seen: 2026-12-12T03:07:41Z

### L-002 - Type-check apps/web with its package script (tsc -b); tsc --noEmit -p . checks nothing there because the root tsconfig only holds references.
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `apps/web` · harmful: 0
- features: employee-climate-survey
- evidence: apps/web/package.json:10 (apps/web)
- last seen: 2026-12-12T03:07:41Z

### L-003 - Run mutation or sensor integration tests with their own TEST_DATABASE_URL and TEST_REDIS_URL; another run in the same floor resets the shared test database and Redis mid-test.
- signal: `gate_fail` · recurrence: 1 feature(s) · scope: `apps/api/test` · harmful: 0
- features: employee-climate-survey
- evidence: .specs/features/employee-climate-survey/validation.md (apps/api/test)
- last seen: 2026-12-12T03:07:42Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
