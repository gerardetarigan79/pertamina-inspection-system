import type { InspectionRecord, MonitoringRecord, ProductionRecord } from "./types";

/**
 * Neon returns NUMERIC columns as strings (for example "10.340"). Everything
 * downstream expects numbers, so records are normalised where they enter the
 * client. Missing or unparsable values become NaN, never a silent 0.
 */
export function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number.NaN;
}

/** Like toNumber, but keeps SQL NULL as null (for optional columns). */
export function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = toNumber(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeInspection(record: InspectionRecord): InspectionRecord {
  return {
    ...record,
    nominalMm: toNumber(record.nominalMm),
    measuredMm: toNumber(record.measuredMm),
    depthMm: toNumber(record.depthMm),
    lengthMm: toNumber(record.lengthMm),
    widthMm: toNumber(record.widthMm),
  };
}

export function normalizeProduction(record: ProductionRecord): ProductionRecord {
  return {
    ...record,
    pressure: toNumber(record.pressure),
    temperature: toNumber(record.temperature),
    gas: toNumber(record.gas),
    water: toNumber(record.water),
    oil: toNumber(record.oil),
    co2Content: toNullableNumber(record.co2Content),
  };
}

export function normalizeMonitoring(record: MonitoringRecord): MonitoringRecord {
  return {
    ...record,
    couponInitialG: toNullableNumber(record.couponInitialG),
    couponFinalG: toNullableNumber(record.couponFinalG),
    exposureDays: toNullableNumber(record.exposureDays),
    injectedL: toNullableNumber(record.injectedL),
    injectionRateLpd: toNullableNumber(record.injectionRateLpd),
    ph: toNullableNumber(record.ph), chlorideMgL: toNullableNumber(record.chlorideMgL),
    dissolvedIronMgL: toNullableNumber(record.dissolvedIronMgL), potentialMv: toNullableNumber(record.potentialMv),
    chainageM: toNullableNumber(record.chainageM), outputVoltageV: toNullableNumber(record.outputVoltageV),
    outputCurrentA: toNullableNumber(record.outputCurrentA),
  };
}

type NumericAssetFields = {
  nominal_thickness?: unknown;
  latest_thickness?: unknown;
  operating_pressure?: unknown;
};

/** Normalises the numeric columns of an /api/assets row. */
export function normalizeAsset<T extends NumericAssetFields>(asset: T): T {
  return {
    ...asset,
    nominal_thickness: toNullableNumber(asset.nominal_thickness),
    latest_thickness: toNullableNumber(asset.latest_thickness),
    operating_pressure: toNullableNumber(asset.operating_pressure),
  };
}
