import assert from "node:assert/strict";
import test from "node:test";
import { assessAssets, summarizeAssessments } from "../app/lib/assessment.ts";
import { assessmentFilename, buildAssessmentCsv, buildAssessmentRows } from "../app/lib/report-csv.ts";

const asset = (id, department = "Pipeline", type = "Pipeline") => ({ id, name: `Asset ${id}`, area: "Handil", department, type });
const rec = (assetId, date, tml, nominalMm, measuredMm) => ({
  assetId, date, tml, method: "UT", nominalMm, measuredMm, corrosionType: "General",
  depthMm: 0, lengthMm: 0, widthMm: 0, notification: "", team: "", source: "test",
});
const records = [
  rec("A", "2026-01-01", "T1", 10, 9), rec("A", "2026-11-01", "T1", 10, 8.9),
  rec("B", "2026-11-01", "T1", 10, 6.5),
];
const assets = [asset("A"), asset("B"), asset("C", "Surface Facility", "Vessel")];
const make = (over = {}) => {
  const assessments = assessAssets(records, assets, { asOf: "2026-12-07" });
  return { generatedAt: "2026-12-07T08:00:00.000Z", scope: ["Facility type: All"], assumptions: ["t-min is provisional"], summary: summarizeAssessments(assessments), assessments, ...over };
};
const section = (rows, title) => rows.findIndex(r => r[0] === title);

test("the report lists the KPIs exactly as the dashboard counts them", () => {
  const rows = buildAssessmentRows(make());
  const at = section(rows, "KEY PERFORMANCE INDICATORS");
  const kpi = Object.fromEntries(rows.slice(at + 2, at + 8));
  assert.equal(kpi["Total assets"], 3);
  assert.equal(kpi["Inspected this year"], 2);
  assert.equal(kpi["Not inspected this year"], 1);
  assert.equal(kpi["Fit for purpose"], 1);
  assert.equal(kpi["Not fit for purpose"], 1);
  assert.equal(kpi["Not assessed (not enough data)"], 1);
});

test("every asset gets a conclusion row with its basis and an honest unknown", () => {
  const rows = buildAssessmentRows(make());
  const at = section(rows, "ASSET CONCLUSIONS");
  const data = rows.slice(at + 2);
  assert.equal(data.length, 3);
  const byId = Object.fromEntries(data.map(r => [r[0], r]));
  assert.match(byId.A[13], /^Fit for purpose\./);
  assert.match(byId.B[13], /^Not fit for purpose\./);
  assert.match(byId.C[13], /^Not assessed\./);
  assert.equal(byId.C[11], "Not estimable");
  assert.equal(byId.B[11], "0 (not fit)");
  assert.equal(byId.A[8], "provisional");
});

test("assumptions and filters are written into the file so the numbers can be defended", () => {
  const csv = buildAssessmentCsv(make());
  assert.ok(csv.includes('"Assumption","t-min is provisional"'));
  assert.ok(csv.includes('"Filter","Facility type: All"'));
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes("\r\n"));
});

test("remaining-life section carries the partner's indicators", () => {
  const rows = buildAssessmentRows(make());
  const at = section(rows, "REMAINING LIFE");
  const labels = rows.slice(at + 2, at + 8).map(r => r[0]);
  assert.deepEqual(labels, [
    "Fit up to 5 years ahead (cumulative)", "Fit up to 10 years ahead (cumulative)", "Needs repair in 1-3 years",
    "Needs repair in 3-5 years", "Needs action within 1 year (includes not fit)", "Remaining life not estimable",
  ]);
});

test("text from the database cannot become a spreadsheet formula", () => {
  const evil = [{ ...asset("=1+1"), name: "@SUM(A1)" }];
  const assessments = assessAssets([], evil, { asOf: "2026-12-07" });
  const csv = buildAssessmentCsv(make({ assessments, summary: summarizeAssessments(assessments) }));
  assert.ok(csv.includes(`"'=1+1"`));
  assert.ok(csv.includes(`"'@SUM(A1)"`));
});

test("an empty register still produces every section", () => {
  const csv = buildAssessmentCsv(make({ assessments: [], summary: summarizeAssessments([]) }));
  for (const title of ["KEY PERFORMANCE INDICATORS", "TOTAL ASSETS BY TYPE", "REMAINING LIFE", "ASSET CONCLUSIONS"]) assert.ok(csv.includes(title), title);
});

test("file name carries the date", () => {
  assert.equal(assessmentFilename(new Date(2026, 11, 7)), "pertamina-assessment-20261207.csv");
});
