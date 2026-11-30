import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkProgramInput, WORK_PROGRAM_STATUSES } from "../app/lib/work-program-validation.ts";

const valid = {
  assetId: "PL-001",
  findingDescription: "External corrosion detected near support clamp.",
  findingReference: "SAP-NOTIF-00042",
  workDescription: "Prepare the work pack and replace the affected pipe section.",
  pic: "Inspection Maintenance Team",
  dueDate: "2027-02-15",
  status: "Planned",
};

test("accepts a complete work program and normalizes text fields", () => {
  const parsed = parseWorkProgramInput({ ...valid, pic: "  Maintenance Team  " });
  assert.equal(parsed?.assetId, "PL-001");
  assert.equal(parsed?.pic, "Maintenance Team");
  assert.equal(parsed?.status, "Planned");
  assert.equal(parsed?.findingReference, "SAP-NOTIF-00042");
});

test("defaults a missing status to Planned", () => {
  const { status: _status, ...payload } = valid;
  assert.equal(parseWorkProgramInput(payload)?.status, "Planned");
});

test("accepts every supported status", () => {
  for (const status of WORK_PROGRAM_STATUSES) {
    assert.equal(parseWorkProgramInput({ ...valid, status })?.status, status);
  }
});

test("rejects unsupported statuses", () => {
  assert.equal(parseWorkProgramInput({ ...valid, status: "Closed" }), null);
  assert.equal(parseWorkProgramInput({ ...valid, status: "planned" }), null);
});

test("requires a registered asset identifier and useful finding/work descriptions", () => {
  assert.equal(parseWorkProgramInput({ ...valid, assetId: "" }), null);
  assert.equal(parseWorkProgramInput({ ...valid, findingDescription: "bad" }), null);
  assert.equal(parseWorkProgramInput({ ...valid, workDescription: "fix" }), null);
});

test("requires a named PIC and valid due date", () => {
  assert.equal(parseWorkProgramInput({ ...valid, pic: " " }), null);
  assert.equal(parseWorkProgramInput({ ...valid, pic: "A" }), null);
  assert.equal(parseWorkProgramInput({ ...valid, dueDate: "2027-02-30" }), null);
  assert.equal(parseWorkProgramInput({ ...valid, dueDate: "15/02/2027" }), null);
});

test("rejects malformed references and unknown properties", () => {
  assert.equal(parseWorkProgramInput({ ...valid, findingReference: "x".repeat(121) }), null);
  assert.equal(parseWorkProgramInput({ ...valid, unknown: "field" }), null);
});

test("accepts a finding without an external reference", () => {
  assert.equal(parseWorkProgramInput({ ...valid, findingReference: "" })?.findingReference, null);
});
