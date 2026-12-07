import type { InspectionRecord } from "./types";

/**
 * Fit-for-purpose assessment and remaining-life estimate (Dashboard + Assessment).
 *
 * Pure functions with no runtime imports so they can be unit-tested directly.
 *
 * PROVISIONAL RULE - not yet approved by the partner (Mr. WLT):
 *  - The register holds no minimum allowable thickness (t-min), so until it does
 *    t-min is taken as a fraction of the nominal thickness (PROVISIONAL_RULE).
 *    A real per-asset t-min, when supplied, always takes precedence.
 *  - Remaining life = (lowest measured thickness - t-min) / worst measured
 *    corrosion rate. This is a screening estimate, not a fitness-for-service
 *    calculation.
 */
export type FitStatus = "Fit for purpose" | "Not fit for purpose" | "Not assessed";
export const FIT_STATUSES: readonly FitStatus[] = ["Fit for purpose", "Not fit for purpose", "Not assessed"];

export type LifeBucket = "Under 1 year" | "1–3 years" | "3–5 years" | "5–10 years" | "10+ years" | "Not estimable";
export const LIFE_BUCKETS: readonly LifeBucket[] = ["Under 1 year", "1–3 years", "3–5 years", "5–10 years", "10+ years", "Not estimable"];

export type AssessmentRule = { minAllowableFraction: number };
export const PROVISIONAL_RULE: AssessmentRule = { minAllowableFraction: 0.7 };

export type AssessmentAssetRef = { id: string; name: string; area: string; department: string; type: string };

export type AssessmentOptions = {
  /** Reference date (YYYY-MM-DD). Its calendar year defines "this year". */
  asOf: string;
  rule?: AssessmentRule;
  /** Real minimum allowable thickness per asset_id, when known (mm). */
  minAllowableMm?: Readonly<Record<string, number>>;
};

export type AssetAssessment = {
  assetId: string;
  assetName: string;
  area: string;
  department: string;
  assetType: string;
  inspectedThisYear: boolean;
  latestInspectionDate: string | null;
  nominalMm: number | null;
  lowestThicknessMm: number | null;
  wallLossPct: number | null;
  minAllowableMm: number | null;
  minAllowableSource: "register" | "provisional" | null;
  corrosionRateMmYr: number | null;
  /** null = cannot be estimated; Infinity = no measurable corrosion; 0 = not fit. */
  remainingLifeYears: number | null;
  fit: FitStatus;
  lifeBucket: LifeBucket;
  conclusion: string;
  basis: string[];
};

const MS_PER_DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_PER_DAY);
const usable = (r: InspectionRecord) => Number.isFinite(r.nominalMm) && r.nominalMm > 0 && Number.isFinite(r.measuredMm);

export function lifeBucketFor(years: number | null): LifeBucket {
  if (years === null || Number.isNaN(years)) return "Not estimable";
  if (years < 1) return "Under 1 year";
  if (years < 3) return "1–3 years";
  if (years < 5) return "3–5 years";
  if (years < 10) return "5–10 years";
  return "10+ years";
}

/** Worst (largest) thickness-loss rate in mm/year over all measurement points with two or more inspections. */
function worstCorrosionRate(records: readonly InspectionRecord[]): number | null {
  const byTml = new Map<string, InspectionRecord[]>();
  for (const r of records) {
    const list = byTml.get(r.tml);
    if (list) list.push(r); else byTml.set(r.tml, [r]);
  }
  let worst: number | null = null;
  for (const series of byTml.values()) {
    const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
    const first = sorted[0], last = sorted[sorted.length - 1];
    const years = daysBetween(first.date, last.date) / 365.25;
    if (!(years > 0)) continue;
    const rate = (first.measuredMm - last.measuredMm) / years;
    worst = worst === null ? rate : Math.max(worst, rate);
  }
  return worst;
}

const mm = (n: number) => n.toFixed(2);

function notAssessed(asset: AssessmentAssetRef, inspectedThisYear: boolean, reason: string): AssetAssessment {
  return {
    assetId: asset.id, assetName: asset.name, area: asset.area, department: asset.department, assetType: asset.type,
    inspectedThisYear, latestInspectionDate: null, nominalMm: null, lowestThicknessMm: null, wallLossPct: null,
    minAllowableMm: null, minAllowableSource: null, corrosionRateMmYr: null, remainingLifeYears: null,
    fit: "Not assessed", lifeBucket: "Not estimable",
    conclusion: `Not assessed. ${reason}`, basis: [reason],
  };
}

export function assessAssets(
  records: readonly InspectionRecord[],
  assets: readonly AssessmentAssetRef[],
  options: AssessmentOptions,
): AssetAssessment[] {
  const rule = options.rule ?? PROVISIONAL_RULE;
  const year = options.asOf.slice(0, 4);
  const byAsset = new Map<string, InspectionRecord[]>();
  for (const r of records) {
    const list = byAsset.get(r.assetId);
    if (list) list.push(r); else byAsset.set(r.assetId, [r]);
  }

  return assets.map((asset): AssetAssessment => {
    const all = byAsset.get(asset.id) ?? [];
    const inspectedThisYear = all.some(r => typeof r.date === "string" && r.date.slice(0, 4) === year);
    if (!all.length) return notAssessed(asset, false, "There are no inspection records for this asset.");

    const good = all.filter(usable);
    if (!good.length) return notAssessed(asset, inspectedThisYear, "Inspection records exist, but none has a usable nominal and measured thickness.");

    const dates = [...new Set(good.map(r => r.date))].sort();
    const latestDate = dates[dates.length - 1];
    const latest = good.filter(r => r.date === latestDate);
    const lowestRecord = latest.reduce((m, r) => (r.measuredMm < m.measuredMm ? r : m), latest[0]);
    const lowest = lowestRecord.measuredMm;
    const nominal = lowestRecord.nominalMm;
    const wallLossPct = Math.max(...latest.map(r => ((r.nominalMm - r.measuredMm) / r.nominalMm) * 100));

    const override = options.minAllowableMm?.[asset.id];
    const hasOverride = typeof override === "number" && Number.isFinite(override) && override > 0;
    const minAllowable = hasOverride ? (override as number) : nominal * rule.minAllowableFraction;
    const source: "register" | "provisional" = hasOverride ? "register" : "provisional";
    const sourceText = hasOverride
      ? `${mm(minAllowable)} mm (from the asset register)`
      : `${mm(minAllowable)} mm (provisional: ${Math.round(rule.minAllowableFraction * 100)}% of the ${mm(nominal)} mm nominal thickness)`;

    const fit = lowest > minAllowable;
    const rate = worstCorrosionRate(good);

    let remainingLife: number | null;
    if (!fit) remainingLife = 0;
    else if (rate === null) remainingLife = null;
    else if (rate <= 0) remainingLife = Number.POSITIVE_INFINITY;
    else remainingLife = (lowest - minAllowable) / rate;

    const lifeText = !fit ? ""
      : remainingLife === null ? " Remaining life cannot be estimated yet because only one inspection is available."
      : remainingLife === Number.POSITIVE_INFINITY ? " No thickness loss was measured between inspections."
      : ` Estimated remaining life is ${remainingLife.toFixed(1)} years at the worst measured corrosion rate of ${mm(rate as number)} mm/yr.`;

    const conclusion = fit
      ? `Fit for purpose. The lowest thickness of ${mm(lowest)} mm is above the minimum allowable thickness of ${mm(minAllowable)} mm.${lifeText}`
      : `Not fit for purpose. The lowest thickness of ${mm(lowest)} mm is at or below the minimum allowable thickness of ${mm(minAllowable)} mm.`;

    const basis = [
      `Latest inspection: ${latestDate}, ${latest.length} measurement point${latest.length === 1 ? "" : "s"}; lowest thickness ${mm(lowest)} mm of ${mm(nominal)} mm nominal (worst wall loss ${wallLossPct.toFixed(1)}%).`,
      `Minimum allowable thickness: ${sourceText}.`,
      rate === null
        ? "Corrosion rate: not available (a rate needs at least two inspections of the same measurement point)."
        : rate <= 0 ? "Corrosion rate: no thickness loss measured between the first and latest inspection."
        : `Corrosion rate: ${mm(rate)} mm/yr (worst measurement point between its first and latest inspection).`,
    ];

    return {
      assetId: asset.id, assetName: asset.name, area: asset.area, department: asset.department, assetType: asset.type,
      inspectedThisYear, latestInspectionDate: latestDate, nominalMm: nominal, lowestThicknessMm: lowest, wallLossPct,
      minAllowableMm: minAllowable, minAllowableSource: source, corrosionRateMmYr: rate, remainingLifeYears: remainingLife,
      fit: fit ? "Fit for purpose" : "Not fit for purpose", lifeBucket: lifeBucketFor(remainingLife),
      conclusion, basis,
    };
  });
}

export type AssessmentSummary = {
  total: number;
  inspectedThisYear: number;
  notInspectedThisYear: number;
  fit: number;
  notFit: number;
  notAssessed: number;
  byAssetType: { label: string; count: number }[];
  byDepartment: { label: string; count: number }[];
  /** Exact partition: every asset is in exactly one bucket. */
  lifeBuckets: Record<LifeBucket, number>;
  /** KPI definitions requested by the partner (the first two are cumulative). */
  life: { fit5: number; fit10: number; repair1to3: number; repair3to5: number; under1: number; unknown: number };
};

function tally(labels: string[]): { label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function summarizeAssessments(list: readonly AssetAssessment[]): AssessmentSummary {
  const lifeBuckets = Object.fromEntries(LIFE_BUCKETS.map(b => [b, 0])) as Record<LifeBucket, number>;
  let inspected = 0, fit = 0, notFit = 0, notAssessed = 0;
  for (const a of list) {
    if (a.inspectedThisYear) inspected++;
    if (a.fit === "Fit for purpose") fit++; else if (a.fit === "Not fit for purpose") notFit++; else notAssessed++;
    lifeBuckets[a.lifeBucket]++;
  }
  return {
    total: list.length,
    inspectedThisYear: inspected,
    notInspectedThisYear: list.length - inspected,
    fit, notFit, notAssessed,
    byAssetType: tally(list.map(a => a.assetType?.trim() || "Unspecified")),
    byDepartment: tally(list.map(a => a.department)),
    lifeBuckets,
    life: {
      fit5: lifeBuckets["5–10 years"] + lifeBuckets["10+ years"],
      fit10: lifeBuckets["10+ years"],
      repair1to3: lifeBuckets["1–3 years"],
      repair3to5: lifeBuckets["3–5 years"],
      under1: lifeBuckets["Under 1 year"],
      unknown: lifeBuckets["Not estimable"],
    },
  };
}

/** Most urgent first: not fit, then the shortest remaining life, then unknown, then not assessed. */
export function compareUrgency(a: AssetAssessment, b: AssetAssessment): number {
  const rank = (x: AssetAssessment) => (x.fit === "Not fit for purpose" ? 0 : x.fit === "Fit for purpose" ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  const life = (x: AssetAssessment) => (x.remainingLifeYears === null ? Number.MAX_VALUE : x.remainingLifeYears);
  return life(a) - life(b) || a.assetId.localeCompare(b.assetId);
}

export function formatRemainingLife(years: number | null): string {
  if (years === null) return "Not estimable";
  if (years === Number.POSITIVE_INFINITY) return "No measurable corrosion";
  if (years <= 0) return "0 (not fit)";
  if (years < 0.1) return "< 0.1 years";
  return `${years.toFixed(1)} years`;
}
