import assert from "node:assert/strict";
import test from "node:test";
import { isDraftCompatibleWithDetail } from "./useExamDraft";
import {
  computeLiveElapsedSeconds,
  computeRemainingSeconds,
} from "./useExamTimer";

test("computeRemainingSeconds and computeLiveElapsedSeconds only count while taking", () => {
  assert.equal(computeRemainingSeconds(20_000, 10_000, "lobby"), null);
  assert.equal(computeRemainingSeconds(20_000, 10_500, "taking"), 10);
  assert.equal(computeRemainingSeconds(10_000, 15_000, "taking"), 0);
  assert.equal(computeLiveElapsedSeconds(10_000, 25_800, "lobby"), 0);
  assert.equal(computeLiveElapsedSeconds(10_000, 25_800, "taking"), 15);
});

test("isDraftCompatibleWithDetail enforces session, attempt, and timed-session invariants", () => {
  const baseDraft = {
    version: 1 as const,
    assessmentId: "a1",
    startedAt: 1000,
    sessionId: "s1",
    previousAttemptId: "att0",
    answers: {},
    flaggedIds: [],
    pageSize: 5 as const,
    currentPage: 1,
    updatedAt: 2000,
  };

  assert.equal(
    isDraftCompatibleWithDetail(baseDraft, {
      session: { id: "s1", startedAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-01T01:00:00Z" },
      attempts: [],
      timeLimitEnabled: true,
    }),
    true,
  );

  assert.equal(
    isDraftCompatibleWithDetail(
      { ...baseDraft, sessionId: undefined },
      {
        session: null,
        attempts: [],
        timeLimitEnabled: true,
      },
    ),
    false,
  );

  assert.equal(
    isDraftCompatibleWithDetail(
      { ...baseDraft, sessionId: undefined, previousAttemptId: "att0" },
      {
        session: null,
        attempts: [
          {
            id: "att1",
            score: 10,
            maxScore: 10,
            percent: 100,
            passed: true,
            submittedAt: "2026-01-01T00:00:00Z",
          },
        ],
        timeLimitEnabled: false,
      },
    ),
    false,
  );
});
