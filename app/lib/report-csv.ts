import type { AlertWithReview } from "./alerts";
import type { AssessmentSummary, AssetAssessment } from "./assessment";
import type { MonitoringRecord, ProductionRecord } from "./types";

/**
 * Consolidated report export (US-18). Pure functions so the exact CSV can be
 * unit-tested. Section order: scope, asset summary, alerts with review results
 * and follow-up, production summary, corrosion monitoring.
 */
export type ReportAssetRow = {
  assetId: string;
  assetName: string;
  department: string;
  condition: string;
  wallLossPct: number | null;
  latestInspection: string | null;
  note: string;
};

export type ProductionSummaryRow = { assetId: string; readings: number; latestDate: string; avgPressure: number; latestOil: number };

/** Follow-up work programs (US-17) linked to an asset. */
export type WorkProgramRow = {
  assetId: string;
  assetName: string;
  status: string;
  dueDate: string;
  pic: string;
  finding: string;
  work: string;
  reference: string;
};

/** "3 work programs (2 In Progress, 1 Planned)", used in the UI and the export. */
export function summarizePrograms(programs: readonly { status: string }[]): string {
  if (!programs.length) return "no work programs";
  const counts = new Map<string, number>();
  for (const p of programs) counts.set(p.status, (counts.get(p.status) ?? 0) + 1);
  const detail = [...counts.entries()].map(([status, n]) => `${n} ${status}`).join(", ");
  return `${programs.length} work program${programs.length === 1 ? "" : "s"} (${detail})`;
}

export type ReportInput = {
  generatedAt: string; // ISO timestamp
  scope: string[]; // human-readable filter lines
  rule: string;
  assets: ReportAssetRow[];
  alerts: AlertWithReview[];
  production: ProductionSummaryRow[];
  monitoring: MonitoringRecord[];
  workPrograms?: WorkProgramRow[];
  notes: string[];
};

/**
 * Quotes a cell. Text that starts with = + - @ (or a tab/CR) is prefixed with an
 * apostrophe so spreadsheet software cannot run it as a formula. Real numbers
 * are written as they are; NaN and null become empty cells.
 */
export function csvCell(value: unknown): string {
  let text: string;
  if (value === null || value === undefined) text = "";
  else if (typeof value === "number") text = Number.isFinite(value) ? String(value) : "";
  else {
    text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

const fixed = (value: number | null | undefined, digits: number) => (value === null || value === undefined || !Number.isFinite(value) ? "" : value.toFixed(digits));

export function summarizeProduction(records: readonly ProductionRecord[]): ProductionSummaryRow[] {
  const byAsset = new Map<string, ProductionRecord[]>();
  for (const r of records) {
    if (!Number.isFinite(r.pressure)) continue;
    const list = byAsset.get(r.assetId);
    if (list) list.push(r); else byAsset.set(r.assetId, [r]);
  }
  return [...byAsset.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([assetId, list]) => {
    const latest = list.reduce((m, r) => (r.date > m.date ? r : m), list[0]);
    return {
      assetId, readings: list.length, latestDate: latest.date,
      avgPressure: list.reduce((s, r) => s + r.pressure, 0) / list.length,
      latestOil: latest.oil,
    };
  });
}

export function buildReportRows(input: ReportInput): unknown[][] {
  const programs = input.workPrograms ?? [];
  const followUp = (a: AlertWithReview) => {
    const base = a.status === "Reviewed" ? (a.note || "Reviewed") : "Pending review";
    const linked = programs.filter(p => p.assetId === a.assetId);
    return linked.length ? `${base} | Work programs: ${summarizePrograms(linked)}` : base;
  };
  const rows: unknown[][] = [
    ["PERTAMINA ASSET INTEGRITY REPORT"],
    ["Generated at", input.generatedAt],
    ["Screening rule", input.rule],
    ...input.scope.map(line => ["Filter", line]),
    ...input.notes.map(line => ["Note", line]),
    [],
    ["ASSET SUMMARY"],
    ["Asset ID", "Asset name", "Facility type", "Condition", "Worst wall loss (%)", "Latest inspection", "Basis"],
    ...input.assets.map(a => [a.assetId, a.assetName, a.department, a.condition, fixed(a.wallLossPct, 1), a.latestInspection ?? "", a.note]),
    [],
    ["ALERTS, REVIEW RESULTS AND FOLLOW-UP"],
    ["Asset ID", "Asset name", "Level", "Review status", "Worst wall loss (%)", "Worst point", "Inspection date", "Reason", "Review note", "Reviewer", "Reviewed at", "Follow-up"],
    ...input.alerts.map(a => [
      a.assetId, a.assetName, a.level, a.status, fixed(a.wallLossPct, 1), a.worstTml, a.inspectionDate, a.reason,
      a.note, a.reviewer ?? "", a.reviewedAt ?? "",
      followUp(a),
    ]),
    [],
    ["FOLLOW-UP WORK PROGRAMS"],
    ["Asset ID", "Asset name", "Status", "Due date", "PIC", "Finding", "Work to be done", "Finding reference"],
    ...programs.map(p => [p.assetId, p.assetName, p.status, p.dueDate, p.pic, p.finding, p.work, p.reference]),
    [],
    ["PRODUCTION SUMMARY"],
    ["Asset ID", "Readings", "Latest reading", "Average pressure (bar)", "Latest oil (BOPD)"],
    ...input.production.map(p => [p.assetId, p.readings, p.latestDate, fixed(p.avgPressure, 1), fixed(p.latestOil, 0)]),
    [],
    ["CORROSION MITIGATION AND MONITORING"],
    ...input.monitoring.map(m => {
      const lossMg = m.couponInitialG === null || m.couponFinalG === null ? null : (m.couponInitialG - m.couponFinalG) * 1000;
      return [
        m.assetId, m.date, m.workflow, m.couponId ?? "", m.exposureDays ?? "", fixed(lossMg, 1),
        fixed(lossMg === null || !m.exposureDays ? null : lossMg / m.exposureDays, 2),
        m.inhibitor, fixed(m.injectedL, 2), fixed(m.injectionRateLpd, 2), m.samplingPoint ?? "",
        fixed(m.ph, 2), fixed(m.chlorideMgL, 2), fixed(m.dissolvedIronMgL, 2), m.scope ?? "",
        m.referenceElectrode ?? "", fixed(m.potentialMv, 1), fixed(m.chainageM, 1),
        fixed(m.outputVoltageV, 2), fixed(m.outputCurrentA, 2), m.notes,
      ];
    }),
  ];
  return rows;
}

/** UTF-8 with BOM so Excel opens accented text correctly; CRLF line endings. */
export function buildReportCsv(input: ReportInput): string {
  return "﻿" + buildReportRows(input).map(row => row.map(csvCell).join(",")).join("\r\n");
}

export function reportFilename(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `pertamina-asset-report-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.csv`;
}

/* ------------------------------ Assessment report ------------------------------ */

export type AssessmentReportInput = {
  generatedAt: string; // ISO timestamp
  scope: string[]; // human-readable filter lines
  assumptions: string[]; // rule and definitions that the conclusions depend on
  summary: AssessmentSummary;
  assessments: AssetAssessment[];
};

const lifeCell = (years: number | null) =>
  years === null ? "Not estimable" : years === Number.POSITIVE_INFINITY ? "No measurable corrosion" : years <= 0 ? "0 (not fit)" : years.toFixed(1);

export function buildAssessmentRows(input: AssessmentReportInput): unknown[][] {
  const { summary: s } = input;
  return [
    ["PERTAMINA ASSET ASSESSMENT REPORT"],
    ["Generated at", input.generatedAt],
    ...input.scope.map(line => ["Filter", line]),
    ...input.assumptions.map(line => ["Assumption", line]),
    [],
    ["KEY PERFORMANCE INDICATORS"],
    ["Indicator", "Assets"],
    ["Total assets", s.total],
    ["Inspected this year", s.inspectedThisYear],
    ["Not inspected this year", s.notInspectedThisYear],
    ["Fit for purpose", s.fit],
    ["Not fit for purpose", s.notFit],
    ["Not assessed (not enough data)", s.notAssessed],
    [],
    ["TOTAL ASSETS BY TYPE"],
    ["Asset type", "Assets"],
    ...s.byAssetType.map(t => [t.label, t.count]),
    [],
    ["REMAINING LIFE"],
    ["Indicator", "Assets"],
    ["Fit up to 5 years ahead (cumulative)", s.life.fit5],
    ["Fit up to 10 years ahead (cumulative)", s.life.fit10],
    ["Needs repair in 1-3 years", s.life.repair1to3],
    ["Needs repair in 3-5 years", s.life.repair3to5],
    ["Needs action within 1 year (includes not fit)", s.life.under1],
    ["Remaining life not estimable", s.life.unknown],
    [],
    ["ASSET CONCLUSIONS"],
    ["Asset ID", "Asset name", "Facility type", "Asset type", "Inspected this year", "Latest inspection", "Lowest thickness (mm)", "Minimum allowable (mm)", "Minimum allowable source", "Worst wall loss (%)", "Corrosion rate (mm/yr)", "Remaining life (years)", "Remaining life band", "Conclusion", "Basis"],
    ...input.assessments.map(a => [
      a.assetId, a.assetName, a.department, a.assetType, a.inspectedThisYear ? "Yes" : "No", a.latestInspectionDate ?? "",
      fixed(a.lowestThicknessMm, 2), fixed(a.minAllowableMm, 2), a.minAllowableSource ?? "", fixed(a.wallLossPct, 1),
      fixed(a.corrosionRateMmYr, 3), lifeCell(a.remainingLifeYears), a.lifeBucket, a.conclusion, a.basis.join(" | "),
    ]),
  ];
}

export function buildAssessmentCsv(input: AssessmentReportInput): string {
  return "﻿" + buildAssessmentRows(input).map(row => row.map(csvCell).join(",")).join("\r\n");
}

export function assessmentFilename(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `pertamina-assessment-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.csv`;
}
