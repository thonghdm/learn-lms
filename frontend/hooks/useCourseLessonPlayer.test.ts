import assert from "node:assert/strict";
import test from "node:test";
import { isTargetLessonLocked } from "./useLessonNavigation";
import { pendingWatch, recordWatch } from "./useLessonPlaybackSync";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

test("pendingWatch and recordWatch preserve monotonic pending watch values and confirmation cleanup", () => {
  const original = (globalThis as { sessionStorage?: unknown }).sessionStorage;
  (globalThis as { sessionStorage: ReturnType<typeof createMemoryStorage> }).sessionStorage =
    createMemoryStorage();
  try {
    const key = "watch-key";
    assert.equal(pendingWatch(key), 0);
    recordWatch(key, 45);
    assert.equal(pendingWatch(key), 45);
    recordWatch(key, 30);
    assert.equal(pendingWatch(key), 45);
    recordWatch(key, 40, true);
    assert.equal(pendingWatch(key), 45);
    recordWatch(key, 45, true);
    assert.equal(pendingWatch(key), 0);
  } finally {
    (globalThis as { sessionStorage?: unknown }).sessionStorage = original;
  }
});

test("isTargetLessonLocked enforces lesson lock, pre-course assessments, and chapter gate", () => {
  const lessons = [{ locked: false }, { locked: false }, { locked: true }];
  assert.equal(
    isTargetLessonLocked({
      targetIndex: -1,
      lessons,
      unmetPreCourseCount: 0,
      firstBlockingChapterIndex: -1,
    }),
    true,
  );
  assert.equal(
    isTargetLessonLocked({
      targetIndex: 2,
      lessons,
      unmetPreCourseCount: 0,
      firstBlockingChapterIndex: -1,
    }),
    true,
  );
  assert.equal(
    isTargetLessonLocked({
      targetIndex: 1,
      lessons,
      unmetPreCourseCount: 1,
      firstBlockingChapterIndex: -1,
    }),
    true,
  );
  assert.equal(
    isTargetLessonLocked({
      targetIndex: 1,
      lessons,
      unmetPreCourseCount: 0,
      firstBlockingChapterIndex: 0,
    }),
    true,
  );
  assert.equal(
    isTargetLessonLocked({
      targetIndex: 1,
      lessons,
      unmetPreCourseCount: 0,
      firstBlockingChapterIndex: 1,
    }),
    false,
  );
});
