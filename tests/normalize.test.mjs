import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAsset, normalizeInspection, normalizeMonitoring, normalizeProduction, toNullableNumber, toNumber } from "../app/lib/normalize.ts";

test("toNumber converts Neon NUMERIC strings and never invents zero", () => {
  assert.equal(toNumber("10.340"), 10.34);
  assert.equal(toNumber(5), 5);
  assert.ok(Number.isNaN(toNumber("")));
  assert.ok(Number.isNaN(toNumber(null)));
  assert.ok(Number.isNaN(toNumber(undefined)));
  assert.ok(Number.isNaN(toNumber("abc")));
});

test("toNullableNumber keeps SQL NULL as null", () => {
  assert.equal(toNullableNumber(null), null);
  assert.equal(toNullableNumber("12.70"), 12.7);
  assert.equal(toNullableNumber("n/a"), null);
});

test("inspection rows from the API become real numbers", () => {
  const row = normalizeInspection({
    assetId: "PHM-PL-001", date: "2026-11-24", tml: "TML-01", method: "UT",
    nominalMm: "12.700", measuredMm: "10.340", corrosionType: "General", depthMm: "2.360",
    lengthMm: "120.00", widthMm: "70.00", notification: "N1", team: "A", source: "SAP",
  });
  assert.equal(row.nominalMm, 12.7);
  assert.equal(row.measuredMm, 10.34);
  assert.equal(row.depthMm, 2.36);
  assert.ok(Number.isFinite(row.measuredMm));
});

test("production rows sum correctly after normalisation (no string concatenation)", () => {
  const rows = ["867.00", "747.00", "987.00"].map(oil => normalizeProduction({
    assetId: "A", date: "2026-11-24", pressure: "43.150", temperature: "69.000", gas: "18.650", water: "425.00", oil, source: "x",
  }));
  assert.equal(rows.reduce((sum, r) => sum + r.oil, 0), 2601);
  assert.equal(rows[0].pressure, 43.15);
});

test("monitoring rows average correctly after normalisation", () => {
  const rows = ["0.50", "60.46"].map(rate => normalizeMonitoring({
    id: "1", workflow: "Corrosion Coupon Reading", assetId: "A", date: "2026-11-24", couponId: "C", couponInitialG: "10.0000", couponFinalG: "9.8500",
    exposureDays: "30", inhibitor: "", injectedL: "15.00", injectionRateLpd: rate, notes: "", source: "Form",
  }));
  const average = rows.reduce((s, r) => s + r.injectionRateLpd, 0) / rows.length;
  assert.ok(Number.isFinite(average));
  assert.equal(average.toFixed(2), "30.48");
});

test("asset numeric columns are normalised and NULL stays null", () => {
  const asset = normalizeAsset({ asset_id: "A", nominal_thickness: "12.70", latest_thickness: null, operating_pressure: "42.8" });
  assert.equal(asset.nominal_thickness, 12.7);
  assert.equal(asset.latest_thickness, null);
  assert.equal(asset.operating_pressure, 42.8);
});

test("monitoring normalizer preserves nullable measurements for different workflows", () => {
  const row = normalizeMonitoring({
    id: "2", workflow: "Water sampling", assetId: "A", date: "2026-12-01", couponId: null,
    couponInitialG: null, couponFinalG: null, exposureDays: null, inhibitor: "", injectedL: null,
    injectionRateLpd: null, notes: "", source: "Form", ph: "7.5",
  });
  assert.equal(row.couponInitialG, null);
  assert.equal(row.couponFinalG, null);
  assert.equal(row.exposureDays, null);
  assert.equal(row.injectedL, null);
  assert.equal(row.injectionRateLpd, null);
  assert.equal(row.ph, 7.5);
});
