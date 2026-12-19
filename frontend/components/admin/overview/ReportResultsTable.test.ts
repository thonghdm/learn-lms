import assert from "node:assert/strict";
import test from "node:test";
import { getVisibleReportColumns, REPORT_COLUMNS } from "./ReportResultsTable";

test("getVisibleReportColumns omits chapterTitle when progress mode is course", () => {
  const cols = getVisibleReportColumns("progress", "course");
  assert.equal(cols.includes("chapterTitle"), false);
  assert.equal(cols.length, REPORT_COLUMNS.progress.length - 1);
});

test("getVisibleReportColumns includes chapterTitle when progress mode is chapter", () => {
  const cols = getVisibleReportColumns("progress", "chapter");
  assert.equal(cols.includes("chapterTitle"), true);
  assert.deepEqual(cols, REPORT_COLUMNS.progress);
});

test("getVisibleReportColumns returns exact columns for other report tabs", () => {
  assert.deepEqual(
    getVisibleReportColumns("assessments", "course"),
    REPORT_COLUMNS.assessments,
  );
  assert.deepEqual(
    getVisibleReportColumns("satisfaction", "course"),
    REPORT_COLUMNS.satisfaction,
  );
});
