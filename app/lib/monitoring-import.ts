import { parseCsv, type Issue, type RowStatus } from "./inspection-import";
import { todayInJakarta } from "./dates";

export type CleanMonitoringRecord = {
  sourceRow: number;
  assetId: string;
  date: string;
  couponId: string;
  couponInitialG: number;
  couponFinalG: number;
  exposureDays: number;
  inhibitor: string;
  injectedL: number;
  injectionRateLpd: number;
  notes: string;
};

export type MonitoringCsvRow = {
  line: number;
  raw: Record<string, string>;
  issues: Issue[];
  status: RowStatus;
  clean?: CleanMonitoringRecord;
};

export type MonitoringParseResult = { fileErrors: string[]; rows: MonitoringCsvRow[] };

const REQUIRED = ["asset_id", "reading_date", "coupon_id", "coupon_initial", "coupon_initial_unit", "coupon_final", "coupon_final_unit", "exposure_days", "injected_l", "injection_rate", "injection_rate_unit"];
const WEIGHT: Record<string, number> = { g: 1, mg: 0.001 };
const RATE: Record<string, number> = { "l/day": 1, "l/h": 24, "gal/day": 3.78541 };

function number(value: string): number {
  const normalized = value.trim().replace(",", ".");
  return normalized && /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}

export function validateMonitoringCsv(text: string, knownAssetIds: string[]): MonitoringParseResult {
  const table = parseCsv(text).filter(row => row.some(cell => cell.trim()));
  if (!table.length) return { fileErrors: ["File is empty."], rows: [] };
  const headers = table[0].map(value => value.trim().toLowerCase().replace(/\s+/g, "_"));
  const missing = REQUIRED.filter(column => !headers.includes(column));
  if (missing.length) return { fileErrors: [`Missing required column(s): ${missing.join(", ")}`], rows: [] };
  if (table.length === 1) return { fileErrors: ["File has a header but no data rows."], rows: [] };

  const known = new Set(knownAssetIds.map(id => id.toUpperCase()));
  const seen = new Set<string>();
  const today = todayInJakarta();
  const rows = table.slice(1).map((cells, index): MonitoringCsvRow => {
    const raw: Record<string, string> = {};
    headers.forEach((header, cellIndex) => { raw[header] = (cells[cellIndex] ?? "").trim(); });
    const issues: Issue[] = [];
    const error = (field: string, message: string) => issues.push({ field, message, level: "error" });
    const assetId = raw.asset_id.toUpperCase();
    const date = raw.reading_date;
    const couponId = raw.coupon_id.trim().toUpperCase();
    const initialUnit = raw.coupon_initial_unit.toLowerCase();
    const finalUnit = raw.coupon_final_unit.toLowerCase();
    const rateUnit = raw.injection_rate_unit.toLowerCase();
    const initial = number(raw.coupon_initial) * (WEIGHT[initialUnit] ?? NaN);
    const final = number(raw.coupon_final) * (WEIGHT[finalUnit] ?? NaN);
    const days = number(raw.exposure_days);
    const injected = number(raw.injected_l);
    const rate = number(raw.injection_rate) * (RATE[rateUnit] ?? NaN);

    if (!assetId || !known.has(assetId)) error("asset_id", "Asset ID was not found in the asset register.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) error("reading_date", "Use a valid date in YYYY-MM-DD format.");
    else if (date > today) error("reading_date", "Reading date cannot be in the future.");
    if (!couponId || couponId.length > 30) error("coupon_id", "Coupon ID is required and must be at most 30 characters.");
    if (!(initialUnit in WEIGHT)) error("coupon_initial_unit", "Use g or mg.");
    if (!(finalUnit in WEIGHT)) error("coupon_final_unit", "Use g or mg.");
    if (!Number.isFinite(initial) || initial <= 0 || initial > 1_000_000) error("coupon_initial", "Initial weight must be positive and within the supported range.");
    if (!Number.isFinite(final) || final < 0 || final > initial) error("coupon_final", "Retrieved weight must be between zero and the initial weight.");
    if (!Number.isInteger(days) || days < 1 || days > 365) error("exposure_days", "Exposure must be a whole number from 1 to 365.");
    if (!Number.isFinite(injected) || injected < 0 || injected > 10_000_000) error("injected_l", "Injected volume must be between zero and 10,000,000 L.");
    if (!(rateUnit in RATE)) error("injection_rate_unit", "Use L/day, L/h, or gal/day.");
    if (!Number.isFinite(rate) || rate < 0 || rate > 10_000_000) error("injection_rate", "Injection rate must be within the supported range.");
    if ((raw.inhibitor ?? "").length > 60) error("inhibitor", "Inhibitor name must be at most 60 characters.");
    if ((raw.notes ?? "").length > 200) error("notes", "Notes must be at most 200 characters.");

    if (assetId && date && couponId) {
      const key = `${assetId}|${date}|${couponId.toLowerCase()}`;
      if (seen.has(key)) error("coupon_id", "Duplicate of an earlier row (same asset, date and coupon).");
      seen.add(key);
    }
    const hasErrors = issues.some(issue => issue.level === "error");
    return {
      line: index + 2,
      raw,
      issues,
      status: hasErrors ? "error" : "valid",
      clean: hasErrors ? undefined : {
        sourceRow: index + 2, assetId, date, couponId,
        couponInitialG: Math.round(initial * 10_000) / 10_000,
        couponFinalG: Math.round(final * 10_000) / 10_000,
        exposureDays: days,
        inhibitor: raw.inhibitor ?? "",
        injectedL: Math.round(injected * 100) / 100,
        injectionRateLpd: Math.round(rate * 100) / 100,
        notes: raw.notes ?? "",
      },
    };
  });
  return { fileErrors: [], rows };
}
