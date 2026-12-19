---
name: performance-load-testing
description: Use for Gate 6 scale, lock-contention, and throughput verification across 50k assignment operations, concurrent HR/learner writes, and attendance-completion recovery backlogs.
---

# Performance & Load Testing

Grounds Gate 6 scale verification in the existing FL-17 V2 50k benchmarks (`docs/fl17-v2/PERFORMANCE-REPORT.md`) and Gate 4/5 integration risks (`docs/BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md` §18).

## Mandatory Checks

1. **50k Assignment Operation Scale & Contention:** Verify `1,000` employees × `50` courses (`50,000` pairs) under concurrent HR reconciliation (`EnrollmentTargetsService`) and learner progress writes with zero timeouts, zero deadlocks, and zero `TenantConfig FOR UPDATE` lock holds during batch execution.
2. **Read-Only Diff Preview Memory & Latency:** Verify `delete-preview` / `edit-preview` at 50k scale completes within Prisma/PostgreSQL budgets with bounded `rssDelta` and zero write-lock contention.
3. **Catalog & Reporting Query Performance:** Verify `GET /courses` catalog queries and Team Center / Admin Overview / `DailyLearningActivity` reporting queries under representative dataset sizes (e.g., 5k courses, 10k+ CSV export rows) without N+1 regressions or cache cross-scope leakage.
4. **Attendance Recovery Backlog Draining (`> 50` Pending):** Verify `CourseCompletionService.recoverPendingAttendanceCompletions` (`limit = 50` ordered by `e."updatedAt" ASC`) drains backlogs `> 50` across sweeps without starving newer pending enrollments behind persistently failing records.
5. **Multi-Worker Contention:** Verify multiple API/worker processes running concurrently do not cause lock-wait spikes, duplicate certificates, or `CertificateSnapshot` race failures.

## Practical Test Procedures

1. Run existing 50k scale E2E suites against an isolated PostgreSQL 16 instance (not port 5432):
   ```powershell
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl17-v2-phase05a-scale.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl17-v2-phase05b-scale.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl17-v2-phase06-scale.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl17-v2-phase07-scale.e2e-spec.ts
   ```
2. Measure `p50`, `p95`, `p99`, `max` batch latency, concurrent HR/learner latency, `rssDelta`, and `pg_stat_activity` / `pg_blocking_pids` lock waits.
3. Execute a `> 50` pending attendance-completion backlog test (e.g., 75–120 pending enrollments including 1+ failing course/asset at the head of `updatedAt ASC`) and verify all healthy enrollments reconcile within bounded sweeps.
4. Verify `10,000` / `10,001` CSV export boundary and `GET /courses` pagination latency on seeded isolated schemas.

## Evidence Requirements

- Exact test command, isolated PostgreSQL host/port/version, fixture row counts (e.g., `1,000 × 50 = 50,000` pairs), and total runtime.
- Recorded `p50` / `p95` / `max` batch timings, concurrent HR/learner sample latencies, timeout/deadlock counts (`0`), and `rssDelta`.
- Evidence of backlog drain behavior when `> 50` pending attendance completions exist.

## Failure Criteria

- Any transaction timeout, deadlock (`40P01`), or unhandled lock-wait spike on `TenantConfig` or `Enrollment`.
- Head-of-line starvation in `recoverPendingAttendanceCompletions` preventing healthy enrollments beyond row 50 from reconciling.
- Unbounded memory growth (`rssDelta` runaway) or OOM during 50k preview/batch or 10k CSV export.

## Safety Boundaries

- **Never** run load or 50k scale tests against production, staging, or port 5432.
- **Never** disable transaction locks or weaken `FOR UPDATE` / `SKIP LOCKED` invariants to chase synthetic throughput.
- Keep scale fixtures strictly inside disposable `?schema=e2e_*` schemas dropped on teardown.
