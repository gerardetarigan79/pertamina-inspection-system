"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { normalizeInspection } from "./normalize";
import { pipelineToInspections, type NominalLookup, type PipelineRow } from "./pipeline-adapter";
import type { InspectionRecord } from "./types";

/**
 * Every inspection measurement in Neon: the consolidated inspection_records
 * plus pipeline CSV imports (pipeline_inspections), which carry no nominal
 * thickness and therefore borrow it from the asset register.
 */
export function useAllInspections(assets: readonly NominalLookup[]) {
  const [base, setBase] = useState<InspectionRecord[]>([]);
  const [pipelineRows, setPipelineRows] = useState<PipelineRow[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [pipelineError, setPipelineError] = useState("");
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    setError("");
    setPipelineError("");
    try {
      const response = await fetch("/api/inspections", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success || !Array.isArray(payload.records)) {
        throw new Error(payload.message ?? "Unable to load inspection records from Neon.");
      }
      setBase((payload.records as InspectionRecord[]).map(normalizeInspection));
      setLoadedAt(new Date());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load inspection records.");
    }
    try {
      const response = await fetch("/api/pipeline-inspections", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success || !Array.isArray(payload.records)) {
        throw new Error(payload.message ?? "Unable to load imported pipeline inspections.");
      }
      setPipelineRows(payload.records as PipelineRow[]);
    } catch (cause) {
      setPipelineError(cause instanceof Error ? cause.message : "Unable to load imported pipeline inspections.");
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const adapted = useMemo(() => pipelineToInspections(pipelineRows, assets), [pipelineRows, assets]);
  const records = useMemo(() => [...base, ...adapted.records], [base, adapted.records]);

  return {
    records, ready, error, pipelineError, loadedAt, reload: load,
    importedPipelineRecords: adapted.records.length,
    skippedNoNominal: adapted.skippedNoNominal,
    skippedInvalid: adapted.skippedInvalid,
  };
}
