import type { Department } from "./types";

export type AssetInput = {
  assetId: string;
  assetName: string;
  assetType: string;
  area: string;
  department: Department;
  materialType: string | null;
  nominalThickness: number | null;
  latestThickness: number | null;
  operatingPressure: number | null;
  condition: string | null;
  lastInspectionDate: string | null;
};

const DEPARTMENTS = ["Pipeline", "Surface Facility"] as const;
const ALLOWED_KEYS = new Set([
  "assetId", "assetName", "assetType", "area", "department", "materialType",
  "nominalThickness", "latestThickness", "operatingPressure", "condition", "lastInspectionDate",
]);

function optionalText(value: unknown, maxLength: number): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const result = value.trim();
  return result.length <= maxLength ? (result || null) : undefined;
}

function optionalNumber(value: unknown): number | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  if (typeof value === "string" && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function validDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) === value;
}

/** Full, allowlisted asset payload shared by create and edit operations. */
export function parseAssetInput(value: unknown): AssetInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(key => !ALLOWED_KEYS.has(key))) return null;

  if (typeof body.assetId !== "string" ||
      typeof body.assetName !== "string" ||
      typeof body.assetType !== "string" ||
      typeof body.area !== "string" ||
      typeof body.department !== "string") return null;

  const assetId = body.assetId.trim();
  const assetName = body.assetName.trim();
  const assetType = body.assetType.trim();
  const area = body.area.trim();

  if (!assetId || assetId.length > 100 || /[\u0000-\u001f\u007f]/.test(assetId)) return null;
  if (!(DEPARTMENTS as readonly string[]).includes(body.department)) return null;
  if (body.department === "Pipeline" ? !/^Pipeline [A-Z]+$/.test(assetName) : !/^Asset [A-Z]+$/.test(assetName)) return null;
  if (!/^Lapangan [A-Z]+$/.test(area)) return null;
  if (assetType.length < 2 || assetType.length > 100) return null;

  const materialType = optionalText(body.materialType, 100);
  const condition = optionalText(body.condition, 50);
  const nominalThickness = optionalNumber(body.nominalThickness);
  const latestThickness = optionalNumber(body.latestThickness);
  const operatingPressure = optionalNumber(body.operatingPressure);

  if (materialType === undefined || condition === undefined ||
      nominalThickness === undefined || latestThickness === undefined ||
      operatingPressure === undefined) return null;

  const dateValue = optionalText(body.lastInspectionDate, 10);
  if (dateValue === undefined || (dateValue !== null && !validDate(dateValue))) return null;

  return {
    assetId, assetName, assetType, area,
    department: body.department as Department,
    materialType,
    nominalThickness,
    latestThickness,
    operatingPressure,
    condition,
    lastInspectionDate: dateValue,
  };
}


export type AssetChangeInput = { asset: AssetInput; reason: string };

/** Require a meaningful correction reason alongside the full asset payload. */
export function parseAssetChangeInput(value: unknown): AssetChangeInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.reason !== "string") return null;

  const reason = body.reason.trim();
  const reasonLength = Array.from(reason).length;
  if (reasonLength < 10 || reasonLength > 1000) return null;

  const { reason: _reason, ...assetPayload } = body;
  const asset = parseAssetInput(assetPayload);
  return asset ? { asset, reason } : null;
}
