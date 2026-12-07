import assert from "node:assert/strict";
import test from "node:test";
import { buildReportCsv, buildReportRows, csvCell, reportFilename, summarizePrograms, summarizeProduction } from "../app/lib/report-csv.ts";

const alert = (over = {}) => ({
  key: "PHM-PL-008|2026-11-24", assetId: "PHM-PL-008", assetName: "Attaka Offshore Flowline", area: "Attaka", department: "Pipeline",
  level: "Critical", inspectionDate: "2026-11-24", wallLossPct: 29.3, worstTml: "TML-03", measuredMm: 7.76, nominalMm: 10.97,
  previousDate: null, previousWallLossPct: null, reason: "Wall loss reached 29.3%", status: "Open", note: "", reviewer: null, reviewedAt: null, ...over,
});
const base = (over = {}) => ({
  generatedAt: "2026-11-30T09:00:00.000Z", scope: ["Facility type: All", "Dates: all"], rule: "Monitoring >= 10%", notes: [],
  assets: [{ assetId: "PHM-PL-008", assetName: "Attaka Offshore Flowline", department: "Pipeline", condition: "Critical", wallLossPct: 29.3, latestInspection: "2026-11-24", note: "Based on one inspection" }],
  alerts: [alert()], production: [], monitoring: [], ...over,
});

test("csvCell quotes, escapes quotes and keeps real numbers intact", () => {
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell(-1.5), '"-1.5"');
  assert.equal(csvCell(Number.NaN), '""');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell("a,b"), '"a,b"');
});

test("csvCell neutralises spreadsheet formulas in text", () => {
  assert.equal(csvCell("=HYPERLINK(\"http://x\")"), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(csvCell("+SUM(A1)"), '"\'+SUM(A1)"');
  assert.equal(csvCell("-2+3"), '"\'-2+3"');
  assert.equal(csvCell("@cmd"), '"\'@cmd"');
  assert.equal(csvCell("normal text"), '"normal text"');
});

test("the report includes review results and follow-up for each alert", () => {
  const open = buildReportRows(base());
  const header = open.findIndex(r => r[0] === "ALERTS, REVIEW RESULTS AND FOLLOW-UP");
  assert.equal(open[header + 2][3], "Open");
  assert.equal(open[header + 2][11], "Pending review");

  const reviewed = buildReportRows(base({ alerts: [alert({ status: "Reviewed", note: "Re-measured on site, confirmed", reviewer: "Inspector A", reviewedAt: "2026-11-25T08:00:00Z" })] }));
  const row = reviewed[reviewed.findIndex(r => r[0] === "ALERTS, REVIEW RESULTS AND FOLLOW-UP") + 2];
  assert.equal(row[3], "Reviewed");
  assert.equal(row[9], "Inspector A");
  assert.equal(row[11], "Re-measured on site, confirmed");
});

test("a malicious review note cannot become a formula in the export", () => {
  const csv = buildReportCsv(base({ alerts: [alert({ status: "Reviewed", note: "=cmd|' /C calc'!A0", reviewer: "x", reviewedAt: "2026-11-25T08:00:00Z" })] }));
  assert.ok(csv.includes(`"'=cmd|' /C calc'!A0"`));
  assert.ok(!csv.includes(`,"=cmd`));
});

test("csv starts with a BOM, uses CRLF and lists the filters that were applied", () => {
  const csv = buildReportCsv(base());
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes("\r\n"));
  assert.ok(csv.includes('"Filter","Facility type: All"'));
  assert.ok(csv.includes('"Screening rule","Monitoring >= 10%"'));
});

test("an empty result still produces every section header", () => {
  const csv = buildReportCsv(base({ assets: [], alerts: [] }));
  for (const title of ["ASSET SUMMARY", "ALERTS, REVIEW RESULTS AND FOLLOW-UP", "FOLLOW-UP WORK PROGRAMS", "PRODUCTION SUMMARY", "CORROSION MITIGATION AND MONITORING"]) assert.ok(csv.includes(title), title);
});

test("monitoring rows are converted to mg and mg/day", () => {
  const rows = buildReportRows(base({ monitoring: [{
    id: "1", workflow: "Corrosion Coupon Reading", assetId: "PHM-PL-001", date: "2026-11-24", couponId: "C1", couponInitialG: 10, couponFinalG: 9.85, exposureDays: 30,
    inhibitor: "A", injectedL: 15, injectionRateLpd: 0.5, notes: "", source: "Form",
  }] }));
  const row = rows[rows.findIndex(r => r[0] === "CORROSION MITIGATION AND MONITORING") + 1];
  assert.equal(row[5], "150.0");
  assert.equal(row[6], "5.00");
});

test("production summary averages numbers and picks the latest reading", () => {
  const mk = (date, pressure, oil) => ({ assetId: "A", date, pressure, temperature: 1, gas: 1, water: 1, oil, source: "x" });
  const [row] = summarizeProduction([mk("2026-11-01", 40, 100), mk("2026-11-03", 44, 120), mk("2026-11-02", 42, 110)]);
  assert.equal(row.readings, 3);
  assert.equal(row.avgPressure, 42);
  assert.equal(row.latestDate, "2026-11-03");
  assert.equal(row.latestOil, 120);
});

const program = (over = {}) => ({
  assetId: "PHM-PL-008", assetName: "Attaka Offshore Flowline", status: "In Progress", dueDate: "2026-12-15", pic: "Team B",
  finding: "29.3% wall loss at TML-03", work: "Install clamp and re-inspect", reference: "N-123", ...over,
});

test("work programs are listed as follow-up and summarised on the alert row", () => {
  const rows = buildReportRows(base({ workPrograms: [program(), program({ status: "Planned", work: "Schedule UT scan" })] }));
  const alertRow = rows[rows.findIndex(r => r[0] === "ALERTS, REVIEW RESULTS AND FOLLOW-UP") + 2];
  assert.match(alertRow[11], /Pending review \| Work programs: 2 work programs \(1 In Progress, 1 Planned\)/);
  const start = rows.findIndex(r => r[0] === "FOLLOW-UP WORK PROGRAMS");
  assert.equal(rows[start + 2][2], "In Progress");
  assert.equal(rows[start + 2][4], "Team B");
  assert.equal(rows[start + 3][6], "Schedule UT scan");
});

test("alerts without work programs keep the plain follow-up text and the section stays present", () => {
  const rows = buildReportRows(base());
  assert.equal(rows[rows.findIndex(r => r[0] === "ALERTS, REVIEW RESULTS AND FOLLOW-UP") + 2][11], "Pending review");
  assert.ok(rows.some(r => r[0] === "FOLLOW-UP WORK PROGRAMS"));
});

test("work program free text cannot become a spreadsheet formula", () => {
  const csv = buildReportCsv(base({ workPrograms: [program({ finding: "=1+1", work: "@SUM(A1)" })] }));
  assert.ok(csv.includes(`"'=1+1"`));
  assert.ok(csv.includes(`"'@SUM(A1)"`));
});

test("summarizePrograms handles zero, one and several statuses", () => {
  assert.equal(summarizePrograms([]), "no work programs");
  assert.equal(summarizePrograms([{ status: "Planned" }]), "1 work program (1 Planned)");
  assert.equal(summarizePrograms([{ status: "Planned" }, { status: "Planned" }, { status: "Completed" }]), "3 work programs (2 Planned, 1 Completed)");
});

test("file name carries the date", () => {
  assert.equal(reportFilename(new Date(2026, 10, 30)), "pertamina-asset-report-20261130.csv");
});

test("workflow report exports water sampling measurements without coupon math", () => {
  const rows = buildReportRows(base({ monitoring: [{
    id: "2", workflow: "Water sampling", assetId: "SF-001", date: "2026-11-25", couponId: null,
    couponInitialG: null, couponFinalG: null, exposureDays: null, inhibitor: "", injectedL: null,
    injectionRateLpd: null, notes: "sampled", source: "Form", samplingPoint: "WT-01", ph: 7.2,
    chlorideMgL: 120, dissolvedIronMgL: 0.5,
  }] }));
  const header = rows.findIndex(r => r[0] === "CORROSION MITIGATION AND MONITORING");
  const row = rows[header + 1];
  assert.equal(row[2], "Water sampling");
  assert.equal(row[10], "WT-01");
  assert.equal(row[11], "7.20");
  assert.equal(row[12], "120.00");
  assert.equal(row[4], "");
  assert.equal(row[5], "");
});
