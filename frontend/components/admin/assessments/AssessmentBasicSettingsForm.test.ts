import assert from "node:assert/strict";
import test from "node:test";
import { initialBasicForm } from "./AssessmentBasicSettingsForm";

test("initialBasicForm applies safe defaults for new assessments", () => {
  const form = initialBasicForm(null, "vi");
  assert.equal(form.title, "");
  assert.equal(form.language, "vi");
  assert.equal(form.status, "DRAFT");
  assert.equal(form.visibility, "PUBLIC");
  assert.equal(form.timeLimitEnabled, false);
  assert.equal(form.timeLimitMinutes, 30);
  assert.equal(form.graded, true);
  assert.equal(form.passScore, 60);
  assert.equal(form.answerRevealRule, "AFTER_PASS");
  assert.equal(form.allowRetake, true);
});
