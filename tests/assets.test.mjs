import assert from "node:assert/strict";
import test from "node:test";
import { parseAssetInput, parseAssetChangeInput } from "../app/lib/asset-validation.ts";

const validAsset = {
  assetId: "PL-001",
  assetName: "North Export Pipeline",
  assetType: "Pipeline",
  area: "North Area",
  department: "Pipeline",
  materialType: "Carbon Steel",
  nominalThickness: "12.5",
  latestThickness: "11.8",
  operatingPressure: "42",
  condition: "Healthy",
  lastInspectionDate: "2026-10-21",
};

test("asset payload is normalized and accepts the Pipeline category", () => {
  const parsed = parseAssetInput({
    ...validAsset,
    assetId: " PL-001 ",
    assetName: " North Export Pipeline ",
    materialType: " Carbon Steel ",
  });
  assert.deepEqual(parsed, {
    assetId: "PL-001",
    assetName: "North Export Pipeline",
    assetType: "Pipeline",
    area: "North Area",
    department: "Pipeline",
    materialType: "Carbon Steel",
    nominalThickness: 12.5,
    latestThickness: 11.8,
    operatingPressure: 42,
    condition: "Healthy",
    lastInspectionDate: "2026-10-21",
  });
});

test("asset payload accepts the Surface Facility category", () => {
  assert.equal(parseAssetInput({ ...validAsset, department: "Surface Facility" })?.department, "Surface Facility");
});

test("asset payload rejects unsupported categories and malformed identifiers", () => {
  assert.equal(parseAssetInput({ ...validAsset, department: "Surface facility" }), null);
  assert.equal(parseAssetInput({ ...validAsset, department: "Other" }), null);
  assert.equal(parseAssetInput({ ...validAsset, assetId: " " }), null);
  assert.equal(parseAssetInput({ ...validAsset, assetId: "A".repeat(101) }), null);
  assert.equal(parseAssetInput({ ...validAsset, assetName: "A" }), null);
});

test("asset payload rejects invalid numbers and dates", () => {
  assert.equal(parseAssetInput({ ...validAsset, nominalThickness: "-1" }), null);
  assert.equal(parseAssetInput({ ...validAsset, latestThickness: "NaN" }), null);
  assert.equal(parseAssetInput({ ...validAsset, operatingPressure: "-0.1" }), null);
  assert.equal(parseAssetInput({ ...validAsset, lastInspectionDate: "2026-02-30" }), null);
  assert.equal(parseAssetInput({ ...validAsset, lastInspectionDate: "21/10/2026" }), null);
});

test("optional asset properties normalize to null", () => {
  const parsed = parseAssetInput({
    ...validAsset,
    materialType: "",
    nominalThickness: "",
    latestThickness: null,
    operatingPressure: "",
    condition: "",
    lastInspectionDate: "",
  });
  assert.equal(parsed?.materialType, null);
  assert.equal(parsed?.nominalThickness, null);
  assert.equal(parsed?.latestThickness, null);
  assert.equal(parsed?.operatingPressure, null);
  assert.equal(parsed?.condition, null);
  assert.equal(parsed?.lastInspectionDate, null);
});

test("asset payload rejects unknown properties instead of mass assigning them", () => {
  assert.equal(parseAssetInput({ ...validAsset, is_sample: true }), null);
  assert.equal(parseAssetInput({ ...validAsset, createdAt: "2026-01-01" }), null);
  assert.equal(parseAssetInput(null), null);
  assert.equal(parseAssetInput([]), null);
});


test("asset correction requires a meaningful reason and preserves it", () => {
  const parsed = parseAssetChangeInput({ ...validAsset, reason: "Corrected asset details using verified register." });
  assert.equal(parsed?.asset.assetId, "PL-001");
  assert.equal(parsed?.reason, "Corrected asset details using verified register.");
});

test("asset correction rejects missing, short, long, and non-string reasons", () => {
  assert.equal(parseAssetChangeInput(validAsset), null);
  assert.equal(parseAssetChangeInput({ ...validAsset, reason: "Fix" }), null);
  assert.equal(parseAssetChangeInput({ ...validAsset, reason: "x".repeat(1001) }), null);
  assert.equal(parseAssetChangeInput({ ...validAsset, reason: 12345 }), null);
  assert.equal(parseAssetChangeInput({ ...validAsset, reason: "valid reason text", extraField: true }), null);
});

test("asset correction rejects asset payloads that fail the existing asset rules", () => {
  assert.equal(parseAssetChangeInput({ ...validAsset, department: "Other", reason: "Corrected from source data." }), null);
  assert.equal(parseAssetChangeInput({ ...validAsset, assetId: "", reason: "Corrected from source data." }), null);
});


test("asset correction reason length counts Unicode characters", () => {
  const reason = "😀".repeat(10);
  assert.equal(parseAssetChangeInput({ ...validAsset, reason })?.reason, reason);
});
