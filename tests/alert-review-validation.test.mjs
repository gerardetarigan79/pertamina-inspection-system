import assert from "node:assert/strict";
import test from "node:test";
import { parseAlertReviewInput } from "../app/lib/alert-review-validation.ts";

const valid = {
  alertKey: "PHM-PL-008|2026-11-24", assetId: "PHM-PL-008", inspectionDate: "2026-11-24",
  level: "Critical", status: "Reviewed", note: "Re-measured TML-03, confirmed.",
};

test("accepts a valid review and trims the note", () => {
  const result = parseAlertReviewInput({ ...valid, note: "  Re-measured TML-03, confirmed.  " });
  assert.equal(result.ok, true);
  assert.equal(result.value.note, "Re-measured TML-03, confirmed.");
});

test("a reviewed alert needs a note, an open one does not", () => {
  assert.equal(parseAlertReviewInput({ ...valid, note: "" }).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, note: "ok" }).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, status: "Open", note: "" }).ok, true);
});

test("rejects bad shapes, keys, dates, levels and statuses", () => {
  assert.equal(parseAlertReviewInput(null).ok, false);
  assert.equal(parseAlertReviewInput([]).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, alertKey: "PHM-PL-008|2026-11-23" }).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, inspectionDate: "2026-02-30", alertKey: "PHM-PL-008|2026-02-30" }).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, level: "Healthy" }).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, status: "Closed" }).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, assetId: "" }).ok, false);
});

test("rejects notes over 1000 characters and non-string input", () => {
  assert.equal(parseAlertReviewInput({ ...valid, note: "x".repeat(1001) }).ok, false);
  assert.equal(parseAlertReviewInput({ ...valid, assetId: 5 }).ok, false);
});
