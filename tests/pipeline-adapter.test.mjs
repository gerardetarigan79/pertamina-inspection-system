import assert from "node:assert/strict";
import test from "node:test";
import { pipelineToInspections } from "../app/lib/pipeline-adapter.ts";

const assets = [
  { id: "PHM-PL-001", nominalThickness: 12.7 },
  { id: "PHM-PL-012", nominalThickness: null },
];

test("imported pipeline rows use the asset register nominal thickness", () => {
  const { records, skippedNoNominal, skippedInvalid } = pipelineToInspections([
    { id: 1, assetId: "PHM-PL-001", date: "2026-11-25", method: "UT", thicknessMm: "10.100", inspector: "Team A" },
  ], assets);
  assert.equal(records.length, 1);
  assert.equal(records[0].nominalMm, 12.7);
  assert.equal(records[0].measuredMm, 10.1);
  assert.equal(skippedNoNominal, 0);
  assert.equal(skippedInvalid, 0);
});

test("rows for assets without nominal thickness are counted, never guessed", () => {
  const { records, skippedNoNominal } = pipelineToInspections([
    { assetId: "PHM-PL-012", date: "2026-11-25", method: "UT", thicknessMm: "11" },
    { assetId: "PHM-XX-999", date: "2026-11-25", method: "UT", thicknessMm: "11" },
  ], assets);
  assert.equal(records.length, 0);
  assert.equal(skippedNoNominal, 2);
});

test("rows with an unusable thickness are skipped as invalid", () => {
  const { records, skippedInvalid } = pipelineToInspections([
    { assetId: "PHM-PL-001", date: "2026-11-25", method: "UT", thicknessMm: "abc" },
    { assetId: "PHM-PL-001", date: "", method: "UT", thicknessMm: 10 },
  ], assets);
  assert.equal(records.length, 0);
  assert.equal(skippedInvalid, 2);
});
