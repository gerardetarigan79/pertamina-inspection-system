import type { InspectionRecord } from "./types";

/** Row returned by /api/pipeline-inspections (CSV import table). */
export type PipelineRow = {
  id?: string | number;
  assetId: string;
  date: string;
  method: string;
  thicknessMm: unknown;
  inspector?: string | null;
  remarks?: string | null;
  source?: string | null;
};

export type NominalLookup = { id: string; nominalThickness?: number | null };

export type AdaptedPipeline = {
  records: InspectionRecord[];
  /** Rows that could not be evaluated because the asset has no nominal thickness. */
  skippedNoNominal: number;
  skippedInvalid: number;
};

const num = (value: unknown): number => {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return Number.NaN;
};

/**
 * Imported pipeline CSV rows only carry a measured thickness. Wall loss needs a
 * nominal value, so it is taken from the asset register. Rows for assets with
 * no nominal thickness are skipped (and counted), never guessed.
 */
export function pipelineToInspections(rows: readonly PipelineRow[], assets: readonly NominalLookup[]): AdaptedPipeline {
  const nominalById = new Map(assets.map(a => [a.id, a.nominalThickness ?? null]));
  const records: InspectionRecord[] = [];
  let skippedNoNominal = 0, skippedInvalid = 0;
  for (const row of rows) {
    const measured = num(row.thicknessMm);
    if (!row.assetId || !row.date || !Number.isFinite(measured)) { skippedInvalid++; continue; }
    const nominal = nominalById.get(row.assetId);
    if (nominal === null || nominal === undefined || !Number.isFinite(nominal) || nominal <= 0) { skippedNoNominal++; continue; }
    records.push({
      assetId: row.assetId,
      category: "thickness",
      date: row.date,
      tml: `${row.method || "Imported"} (import)`,
      method: row.method || "Imported",
      nominalMm: nominal,
      measuredMm: measured,
      corrosionType: "—",
      depthMm: Number.NaN,
      lengthMm: Number.NaN,
      widthMm: Number.NaN,
      notification: "",
      team: row.inspector ?? "",
      source: row.source ?? "Pipeline CSV import",
    });
  }
  return { records, skippedNoNominal, skippedInvalid };
}
