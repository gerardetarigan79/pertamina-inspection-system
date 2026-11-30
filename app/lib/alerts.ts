import type { InspectionRecord } from "./types";

/**
 * Alert evaluation (US-9). Pure functions with no runtime imports so they can
 * be unit-tested directly. The thresholds are passed in by the caller; they
 * are PROVISIONAL until the partner (Mr. WLT) confirms the rule.
 */
export type AlertLevel = "Critical" | "Attention" | "Monitoring";
export const ALERT_LEVELS: readonly AlertLevel[] = ["Critical", "Attention", "Monitoring"];
export const ALERT_SEVERITY: Readonly<Record<AlertLevel, number>> = { Critical: 0, Attention: 1, Monitoring: 2 };

export type AlertRule = { monitoring: number; attention: number; critical: number };
export type AlertAssetRef = { id: string; name: string; area: string; department: string };

export type Alert = {
  key: string; // asset_id|inspection_date: one alert per asset per inspection campaign
  assetId: string;
  assetName: string;
  area: string;
  department: string;
  level: AlertLevel;
  inspectionDate: string; // YYYY-MM-DD
  wallLossPct: number;
  worstTml: string;
  measuredMm: number;
  nominalMm: number;
  previousDate: string | null;
  previousWallLossPct: number | null;
  reason: string;
};

export type ReviewStatus = "Open" | "Reviewed";
export type AlertReview = {
  alertKey: string;
  status: ReviewStatus;
  note: string;
  reviewer: string | null;
  reviewedAt: string | null; // ISO timestamp
};
export type AlertWithReview = Alert & { status: ReviewStatus; note: string; reviewer: string | null; reviewedAt: string | null };

export type EvaluateOptions = { from?: string; to?: string };

export const alertKey = (assetId: string, inspectionDate: string) => `${assetId}|${inspectionDate}`;

export function levelFor(wallLossPct: number, rule: AlertRule): AlertLevel | null {
  if (!Number.isFinite(wallLossPct)) return null;
  if (wallLossPct >= rule.critical) return "Critical";
  if (wallLossPct >= rule.attention) return "Attention";
  if (wallLossPct >= rule.monitoring) return "Monitoring";
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

const wallLoss = (nominal: number, measured: number) => ((nominal - measured) / nominal) * 100;
const usable = (r: InspectionRecord) => Number.isFinite(r.nominalMm) && r.nominalMm > 0 && Number.isFinite(r.measuredMm);

type Worst = { date: string; loss: number; tml: string; measured: number; nominal: number };

function worstOfCampaign(records: InspectionRecord[], date: string): Worst {
  let worst: Worst | null = null;
  for (const r of records) {
    if (r.date !== date) continue;
    const loss = wallLoss(r.nominalMm, r.measuredMm);
    if (!worst || loss > worst.loss) worst = { date, loss, tml: r.tml, measured: r.measuredMm, nominal: r.nominalMm };
  }
  return worst as Worst;
}

/**
 * One alert per asset, taken from its latest usable inspection campaign inside
 * the optional date range. Re-running the evaluation on the same data yields
 * the same keys, so alerts can never be duplicated.
 */
export function evaluateAlerts(
  records: readonly InspectionRecord[],
  assets: readonly AlertAssetRef[],
  rule: AlertRule,
  options: EvaluateOptions = {},
): Alert[] {
  const { from, to } = options;
  if (from && to && from > to) return [];
  const byAsset = new Map<string, InspectionRecord[]>();
  for (const r of records) {
    if (!usable(r)) continue;
    if (from && r.date < from) continue;
    if (to && r.date > to) continue;
    const list = byAsset.get(r.assetId);
    if (list) list.push(r); else byAsset.set(r.assetId, [r]);
  }

  const alerts = new Map<string, Alert>();
  for (const asset of assets) {
    const recs = byAsset.get(asset.id);
    if (!recs?.length) continue;
    const dates = [...new Set(recs.map(r => r.date))].sort();
    const latest = worstOfCampaign(recs, dates[dates.length - 1]);
    const level = levelFor(latest.loss, rule);
    if (!level) continue;
    const previous = dates.length > 1 ? worstOfCampaign(recs, dates[dates.length - 2]) : null;
    const threshold = rule[level.toLowerCase() as "critical" | "attention" | "monitoring"];
    const trend = previous
      ? ` Previous inspection (${dayLabel(previous.date)}): ${previous.loss.toFixed(1)}%.`
      : " This is the first inspection in the selected range.";
    const key = alertKey(asset.id, latest.date);
    alerts.set(key, {
      key, assetId: asset.id, assetName: asset.name, area: asset.area, department: asset.department,
      level, inspectionDate: latest.date, wallLossPct: latest.loss, worstTml: latest.tml,
      measuredMm: latest.measured, nominalMm: latest.nominal,
      previousDate: previous?.date ?? null, previousWallLossPct: previous?.loss ?? null,
      reason: `Wall loss reached ${latest.loss.toFixed(1)}% at ${latest.tml} (${latest.measured.toFixed(2)} mm measured vs ${latest.nominal.toFixed(2)} mm nominal) on ${dayLabel(latest.date)}, at or above the ${level} threshold of ${threshold}%.${trend}`,
    });
  }

  return [...alerts.values()].sort((a, b) =>
    ALERT_SEVERITY[a.level] - ALERT_SEVERITY[b.level] || b.wallLossPct - a.wallLossPct || a.assetId.localeCompare(b.assetId));
}

export function attachReviews(alerts: readonly Alert[], reviews: readonly AlertReview[]): AlertWithReview[] {
  const byKey = new Map(reviews.map(r => [r.alertKey, r]));
  return alerts.map(alert => {
    const review = byKey.get(alert.key);
    return {
      ...alert,
      status: review?.status ?? "Open",
      note: review?.note ?? "",
      reviewer: review?.reviewer ?? null,
      reviewedAt: review?.reviewedAt ?? null,
    };
  });
}

export type AlertFilters = {
  assetId?: string;
  level?: AlertLevel | "";
  status?: ReviewStatus | "";
  from?: string;
  to?: string;
};

/** Filters on the alert's inspection date, level, review status and asset. */
export function filterAlerts(alerts: readonly AlertWithReview[], filters: AlertFilters): AlertWithReview[] {
  const { assetId, level, status, from, to } = filters;
  if (from && to && from > to) return [];
  return alerts.filter(a =>
    (!assetId || a.assetId === assetId) &&
    (!level || a.level === level) &&
    (!status || a.status === status) &&
    (!from || a.inspectionDate >= from) &&
    (!to || a.inspectionDate <= to));
}

export function countByStatus(alerts: readonly AlertWithReview[]): { open: number; reviewed: number; openCritical: number } {
  let open = 0, reviewed = 0, openCritical = 0;
  for (const a of alerts) {
    if (a.status === "Open") { open++; if (a.level === "Critical") openCritical++; } else reviewed++;
  }
  return { open, reviewed, openCritical };
}
