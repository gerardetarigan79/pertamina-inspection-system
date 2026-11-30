import type { AlertLevel, ReviewStatus } from "./alerts";

export type AlertReviewInput = {
  alertKey: string;
  assetId: string;
  inspectionDate: string;
  level: AlertLevel;
  status: ReviewStatus;
  note: string;
};

export type ParsedReview = { ok: true; value: AlertReviewInput } | { ok: false; message: string };

const LEVELS: readonly string[] = ["Critical", "Attention", "Monitoring"];
const STATUSES: readonly string[] = ["Open", "Reviewed"];
export const MIN_REVIEW_NOTE = 5;
export const MAX_REVIEW_NOTE = 1000;

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Validates an alert review submitted from the browser. Nothing is trusted. */
export function parseAlertReviewInput(body: unknown): ParsedReview {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, message: "Review payload must be an object." };
  const input = body as Record<string, unknown>;
  const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");

  const assetId = str(input.assetId);
  const inspectionDate = str(input.inspectionDate);
  const key = str(input.alertKey);
  const level = str(input.level);
  const status = str(input.status);
  const note = typeof input.note === "string" ? input.note.trim() : "";

  if (!assetId || assetId.length > 100) return { ok: false, message: "A valid asset ID is required." };
  if (!isRealDate(inspectionDate)) return { ok: false, message: "Inspection date must be a valid date (YYYY-MM-DD)." };
  if (key !== `${assetId}|${inspectionDate}`) return { ok: false, message: "Alert key does not match the asset and inspection date." };
  if (!LEVELS.includes(level)) return { ok: false, message: "Alert level must be Critical, Attention or Monitoring." };
  if (!STATUSES.includes(status)) return { ok: false, message: "Status must be Open or Reviewed." };
  if (note.length > MAX_REVIEW_NOTE) return { ok: false, message: `Review note cannot exceed ${MAX_REVIEW_NOTE} characters.` };
  if (status === "Reviewed" && note.length < MIN_REVIEW_NOTE) {
    return { ok: false, message: `Add a review note of at least ${MIN_REVIEW_NOTE} characters before marking an alert as reviewed.` };
  }
  return { ok: true, value: { alertKey: key, assetId, inspectionDate, level: level as AlertLevel, status: status as ReviewStatus, note } };
}
