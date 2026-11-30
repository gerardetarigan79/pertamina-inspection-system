import assert from "node:assert/strict";
import test from "node:test";
import { alertKey, attachReviews, countByStatus, evaluateAlerts, filterAlerts, levelFor } from "../app/lib/alerts.ts";
import { normalizeInspection } from "../app/lib/normalize.ts";

const RULE = { monitoring: 10, attention: 15, critical: 20 };
const assets = [
  { id: "PHM-PL-008", name: "Attaka Offshore Flowline", area: "Attaka", department: "Pipeline" },
  { id: "PHM-SF-033", name: "Process Manifold Piping", area: "Attaka", department: "Surface Facility" },
  { id: "PHM-SF-014", name: "Central Processing Facility", area: "Bekapai", department: "Surface Facility" },
  { id: "PHM-SF-027", name: "Gas Scrubber V-204", area: "Tunu", department: "Surface Facility" },
];
const rec = (assetId, date, tml, nominalMm, measuredMm) => ({
  assetId, date, tml, method: "UT", nominalMm, measuredMm, corrosionType: "General",
  depthMm: 0, lengthMm: 0, widthMm: 0, notification: "", team: "", source: "test",
});

// Mirrors the values seen in Neon on 24 Nov 2026.
const data = [
  rec("PHM-PL-008", "2026-11-12", "TML-03", 10.97, 8.1),
  rec("PHM-PL-008", "2026-11-24", "TML-01", 10.97, 8.06),
  rec("PHM-PL-008", "2026-11-24", "TML-03", 10.97, 7.76),
  rec("PHM-SF-033", "2026-11-24", "TML-01", 10.97, 9.16),
  rec("PHM-SF-014", "2026-11-24", "TML-03", 12.7, 11.18),
  rec("PHM-SF-027", "2026-11-24", "TML-01", 19.05, 17.6),
];

test("levelFor applies the provisional thresholds at their boundaries", () => {
  assert.equal(levelFor(9.99, RULE), null);
  assert.equal(levelFor(10, RULE), "Monitoring");
  assert.equal(levelFor(15, RULE), "Attention");
  assert.equal(levelFor(20, RULE), "Critical");
  assert.equal(levelFor(Number.NaN, RULE), null);
});

test("flags Critical, Attention and Monitoring assets and ignores healthy ones", () => {
  const alerts = evaluateAlerts(data, assets, RULE);
  assert.deepEqual(alerts.map(a => [a.assetId, a.level]), [
    ["PHM-PL-008", "Critical"],
    ["PHM-SF-033", "Attention"],
    ["PHM-SF-014", "Monitoring"],
  ]);
  const critical = alerts[0];
  assert.equal(critical.worstTml, "TML-03");
  assert.equal(critical.wallLossPct.toFixed(1), "29.3");
  assert.match(critical.reason, /29\.3%/);
  assert.match(critical.reason, /Critical threshold of 20%/);
  assert.match(critical.reason, /Previous inspection \(12 Nov 2026\)/);
});

test("pipeline assets are evaluated like any other asset", () => {
  assert.ok(evaluateAlerts(data, assets, RULE).some(a => a.department === "Pipeline"));
});

test("regression: raw Neon strings are rejected, normalised rows produce alerts", () => {
  const asStrings = data.map(r => ({ ...r, nominalMm: String(r.nominalMm), measuredMm: String(r.measuredMm) }));
  assert.equal(evaluateAlerts(asStrings, assets, RULE).length, 0);
  assert.equal(evaluateAlerts(asStrings.map(normalizeInspection), assets, RULE).length, 3);
});

test("alerts are never duplicated, even with duplicate rows or repeated runs", () => {
  const doubled = [...data, ...data];
  const first = evaluateAlerts(doubled, assets, RULE);
  const second = evaluateAlerts(doubled, assets, RULE);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map(a => a.key)).size, 3);
  assert.deepEqual(first.map(a => a.key), second.map(a => a.key));
  assert.equal(first[0].key, alertKey("PHM-PL-008", "2026-11-24"));
});

test("only the latest campaign in the range is evaluated", () => {
  const improved = [...data, rec("PHM-SF-033", "2026-11-25", "TML-01", 10.97, 10.5)];
  assert.ok(!evaluateAlerts(improved, assets, RULE).some(a => a.assetId === "PHM-SF-033"));
});

test("date range limits which campaign is used, and an inverted range yields nothing", () => {
  const ranged = evaluateAlerts(data, assets, RULE, { to: "2026-11-20" });
  assert.deepEqual(ranged.map(a => [a.assetId, a.inspectionDate]), [["PHM-PL-008", "2026-11-12"]]);
  assert.equal(evaluateAlerts(data, assets, RULE, { from: "2026-12-01", to: "2026-11-01" }).length, 0);
});

test("records with missing nominal or measured values are ignored, not treated as zero", () => {
  const broken = [rec("PHM-SF-033", "2026-11-24", "TML-01", 0, 5), rec("PHM-SF-014", "2026-11-24", "TML-01", 12.7, Number.NaN)];
  assert.equal(evaluateAlerts(broken, assets, RULE).length, 0);
});

test("review status is attached by key and defaults to Open", () => {
  const alerts = evaluateAlerts(data, assets, RULE);
  const reviewed = attachReviews(alerts, [{
    alertKey: alertKey("PHM-PL-008", "2026-11-24"), status: "Reviewed", note: "Checked on site", reviewer: "Inspector A", reviewedAt: "2026-11-24T08:00:00Z",
  }]);
  assert.equal(reviewed[0].status, "Reviewed");
  assert.equal(reviewed[0].reviewer, "Inspector A");
  assert.equal(reviewed[1].status, "Open");
  assert.deepEqual(countByStatus(reviewed), { open: 2, reviewed: 1, openCritical: 0 });
});

test("filters combine asset, level, status and date range", () => {
  const list = attachReviews(evaluateAlerts(data, assets, RULE), []);
  assert.equal(filterAlerts(list, { level: "Critical" }).length, 1);
  assert.equal(filterAlerts(list, { assetId: "PHM-SF-014" }).length, 1);
  assert.equal(filterAlerts(list, { status: "Reviewed" }).length, 0);
  assert.equal(filterAlerts(list, { from: "2026-11-25" }).length, 0);
  assert.equal(filterAlerts(list, { from: "2026-12-01", to: "2026-11-01" }).length, 0);
});
