import assert from "node:assert/strict";
import test from "node:test";
import { PROVISIONAL_RULE, assessAssets, compareUrgency, formatRemainingLife, lifeBucketFor, summarizeAssessments } from "../app/lib/assessment.ts";

const AS_OF = "2026-12-07";
const asset = (id, department = "Pipeline", type = "Pipeline") => ({ id, name: `Asset ${id}`, area: "Handil", department, type });
const rec = (assetId, date, tml, nominalMm, measuredMm) => ({
  assetId, date, tml, method: "UT", nominalMm, measuredMm, corrosionType: "General",
  depthMm: 0, lengthMm: 0, widthMm: 0, notification: "", team: "", source: "test",
});
const campaign = (assetId, date, nominal, values) => values.map((v, i) => rec(assetId, date, `TML-0${i + 1}`, nominal, v));

// Hand-calculated from the figures stored in Neon on 24 Nov 2026.
const data = [
  ...campaign("PL-001", "2026-11-12", 12.7, [10.22, 10.14, 10.06]), ...campaign("PL-001", "2026-11-24", 12.7, [10.34, 10.19, 10.04]),
  ...campaign("PL-008", "2026-11-12", 10.97, [8.1, 8.0, 7.9]),      ...campaign("PL-008", "2026-11-24", 10.97, [8.06, 7.91, 7.76]),
  ...campaign("SF-014", "2026-11-12", 12.7, [11.5, 11.4, 11.2]),    ...campaign("SF-014", "2026-11-24", 12.7, [11.48, 11.33, 11.18]),
  ...campaign("SF-021", "2026-11-24", 15.88, [14.9, 14.6, 14.29]),
  ...campaign("OLD-1", "2025-06-01", 10, [9, 9, 9]),
];
const assets = [asset("PL-001"), asset("PL-008"), asset("SF-014", "Surface Facility", "Vessel"), asset("SF-021", "Surface Facility", "Vessel"), asset("OLD-1"), asset("NONE-1")];
const by = list => Object.fromEntries(list.map(a => [a.assetId, a]));
const run = (opts = {}) => by(assessAssets(data, assets, { asOf: AS_OF, ...opts }));

test("the provisional rule is stated, not hidden: t-min is 70% of nominal", () => {
  assert.equal(PROVISIONAL_RULE.minAllowableFraction, 0.7);
});

test("PL-001: fit, t-min 8.89 mm, worst rate 0.61 mm/yr, about 1.9 years left", () => {
  const a = run()["PL-001"];
  assert.equal(a.fit, "Fit for purpose");
  assert.equal(a.minAllowableSource, "provisional");
  assert.equal(a.minAllowableMm.toFixed(2), "8.89");
  assert.equal(a.lowestThicknessMm, 10.04);
  assert.ok(Math.abs(a.corrosionRateMmYr - 0.6088) < 0.01, a.corrosionRateMmYr);
  assert.ok(Math.abs(a.remainingLifeYears - 1.89) < 0.05, a.remainingLifeYears);
  assert.equal(a.lifeBucket, "1–3 years");
  assert.match(a.conclusion, /^Fit for purpose\./);
  assert.match(a.conclusion, /remaining life is 1\.[89] years/);
});

test("PL-008: still above t-min by 0.08 mm but corroding fast, so under one year", () => {
  const a = run()["PL-008"];
  assert.equal(a.fit, "Fit for purpose");
  assert.equal(a.minAllowableMm.toFixed(3), "7.679");
  assert.ok(a.remainingLifeYears > 0 && a.remainingLifeYears < 0.05, a.remainingLifeYears);
  assert.equal(a.lifeBucket, "Under 1 year");
});

test("SF-014 falls in 1-3 years; SF-021 has one inspection so its life is not estimable", () => {
  assert.equal(run()["SF-014"].lifeBucket, "1–3 years");
  const single = run()["SF-021"];
  assert.equal(single.fit, "Fit for purpose");
  assert.equal(single.corrosionRateMmYr, null);
  assert.equal(single.remainingLifeYears, null);
  assert.equal(single.lifeBucket, "Not estimable");
  assert.match(single.conclusion, /only one inspection/);
});

test("an asset at or below t-min is not fit, with zero remaining life", () => {
  const bad = assessAssets([...campaign("BAD", "2026-11-01", 10, [6.9, 7.5])], [asset("BAD")], { asOf: AS_OF })[0];
  assert.equal(bad.fit, "Not fit for purpose");
  assert.equal(bad.remainingLifeYears, 0);
  assert.equal(bad.lifeBucket, "Under 1 year");
  assert.match(bad.conclusion, /^Not fit for purpose\./);
  const exactly = assessAssets([rec("EDGE", "2026-11-01", "TML-01", 10, 7)], [asset("EDGE")], { asOf: AS_OF })[0];
  assert.equal(exactly.fit, "Not fit for purpose", "equal to t-min counts as not fit");
});

test("a real t-min from the register overrides the provisional fraction", () => {
  const strict = run({ minAllowableMm: { "PL-001": 10.04 } })["PL-001"];
  assert.equal(strict.fit, "Not fit for purpose");
  assert.equal(strict.minAllowableSource, "register");
  assert.match(strict.basis[1], /from the asset register/);
  const relaxed = run({ minAllowableMm: { "PL-001": 9 } })["PL-001"];
  assert.equal(relaxed.fit, "Fit for purpose");
  assert.equal(run({ minAllowableMm: { "PL-001": -3 } })["PL-001"].minAllowableSource, "provisional", "invalid overrides are ignored");
});

test("no measurable corrosion means no end-of-life within the horizon", () => {
  const flat = assessAssets([...campaign("FLAT", "2026-01-01", 10, [9, 9]), ...campaign("FLAT", "2026-11-01", 10, [9, 9])], [asset("FLAT")], { asOf: AS_OF })[0];
  assert.equal(flat.remainingLifeYears, Number.POSITIVE_INFINITY);
  assert.equal(flat.lifeBucket, "10+ years");
  assert.equal(formatRemainingLife(flat.remainingLifeYears), "No measurable corrosion");
});

test("assets without usable data are Not assessed with a reason, never guessed", () => {
  const none = run()["NONE-1"];
  assert.equal(none.fit, "Not assessed");
  assert.equal(none.lifeBucket, "Not estimable");
  assert.match(none.conclusion, /no inspection records/);
  const broken = assessAssets([rec("BRK", "2026-11-01", "T", 0, 5), rec("BRK", "2026-11-01", "T2", 10, Number.NaN)], [asset("BRK")], { asOf: AS_OF })[0];
  assert.equal(broken.fit, "Not assessed");
  assert.match(broken.conclusion, /usable nominal and measured/);
  assert.equal(broken.inspectedThisYear, true, "an inspection record this year still counts as inspected");
});

test("inspected this year uses the calendar year of the reference date", () => {
  const r = run();
  assert.equal(r["PL-001"].inspectedThisYear, true);
  assert.equal(r["OLD-1"].inspectedThisYear, false);
  assert.equal(r["NONE-1"].inspectedThisYear, false);
  const next = by(assessAssets(data, assets, { asOf: "2027-01-02" }));
  assert.equal(next["PL-001"].inspectedThisYear, false, "a new year resets the count");
});

test("an old but fit asset is assessed from its latest data even if it was not inspected this year", () => {
  const old = run()["OLD-1"];
  assert.equal(old.inspectedThisYear, false);
  assert.equal(old.fit, "Fit for purpose");
  assert.equal(old.latestInspectionDate, "2025-06-01");
});

test("bucket boundaries", () => {
  assert.equal(lifeBucketFor(0.999), "Under 1 year");
  assert.equal(lifeBucketFor(1), "1–3 years");
  assert.equal(lifeBucketFor(2.999), "1–3 years");
  assert.equal(lifeBucketFor(3), "3–5 years");
  assert.equal(lifeBucketFor(5), "5–10 years");
  assert.equal(lifeBucketFor(10), "10+ years");
  assert.equal(lifeBucketFor(Number.POSITIVE_INFINITY), "10+ years");
  assert.equal(lifeBucketFor(null), "Not estimable");
});

test("summary: counts add up and the life buckets partition every asset exactly once", () => {
  const list = assessAssets(data, assets, { asOf: AS_OF });
  const s = summarizeAssessments(list);
  assert.equal(s.total, 6);
  assert.equal(s.inspectedThisYear, 4);
  assert.equal(s.notInspectedThisYear, 2);
  assert.equal(s.fit + s.notFit + s.notAssessed, s.total);
  assert.equal(Object.values(s.lifeBuckets).reduce((a, b) => a + b, 0), s.total);
  assert.equal(s.life.under1, 1);
  assert.equal(s.life.repair1to3, 2);
  assert.equal(s.life.unknown, 3);
  assert.equal(s.notAssessed, 1);
  assert.deepEqual(s.byDepartment, [{ label: "Pipeline", count: 4 }, { label: "Surface Facility", count: 2 }]);
  assert.deepEqual(s.byAssetType[0], { label: "Pipeline", count: 4 });
});

test("partner KPIs: fit-for-5-years is cumulative with fit-for-10-years", () => {
  const flat = assessAssets([...campaign("F", "2026-01-01", 10, [9]), ...campaign("F", "2026-11-01", 10, [9])], [asset("F")], { asOf: AS_OF });
  // 0.15 mm/yr with 1.0 mm of margin above t-min (7 mm) gives about 6.7 years.
  const slow = assessAssets([...campaign("S", "2025-11-01", 10, [8.15]), ...campaign("S", "2026-11-01", 10, [8.0])], [asset("S")], { asOf: AS_OF });
  assert.equal(slow[0].lifeBucket, "5–10 years");
  const s = summarizeAssessments([...flat, ...slow]);
  assert.equal(s.life.fit10, 1, "only the flat asset lasts 10 years");
  assert.equal(s.life.fit5, 2, "both the flat and the slow asset last 5 years");
  assert.ok(s.life.fit5 >= s.life.fit10);
});

test("urgency order: not fit, then shortest life, then unknown, then not assessed", () => {
  const list = assessAssets([...data, ...campaign("BAD", "2026-11-01", 10, [6.9])], [...assets, asset("BAD")], { asOf: AS_OF }).sort(compareUrgency);
  assert.equal(list[0].assetId, "BAD");
  assert.equal(list[1].assetId, "PL-008");
  assert.equal(list[list.length - 1].fit, "Not assessed");
  const unknownIndex = list.findIndex(a => a.lifeBucket === "Not estimable" && a.fit === "Fit for purpose");
  const knownIndex = list.findIndex(a => a.assetId === "SF-014");
  assert.ok(knownIndex < unknownIndex);
});

test("inputs are not mutated", () => {
  const copy = JSON.stringify(data);
  assessAssets(data, assets, { asOf: AS_OF });
  assert.equal(JSON.stringify(data), copy);
});

test("remaining life is shown in plain words, including the very short and the unknown cases", () => {
  assert.equal(formatRemainingLife(null), "Not estimable");
  assert.equal(formatRemainingLife(0), "0 (not fit)");
  assert.equal(formatRemainingLife(0.019), "< 0.1 years");
  assert.equal(formatRemainingLife(1.894), "1.9 years");
  assert.equal(formatRemainingLife(Number.POSITIVE_INFINITY), "No measurable corrosion");
});
