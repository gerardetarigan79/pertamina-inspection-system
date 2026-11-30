"use client";

import { useState } from "react";
import InspectionImport from "./InspectionImport";
import MonitoringImport from "./MonitoringImport";
import type { CleanRecord } from "../lib/inspection-import";

type Props = {
  knownAssetIds: string[];
  canImport?: boolean;
  canImportMonitoring?: boolean;
  onInspectionImported?: (count: number, records: CleanRecord[]) => void;
  onMonitoringImported?: (count: number) => void;
};

export default function DataImportWorkspace({ knownAssetIds, canImport = false, canImportMonitoring = false, onInspectionImported, onMonitoringImported }: Props) {
  const [dataType, setDataType] = useState<"Pipeline inspection" | "Corrosion monitoring">("Pipeline inspection");
  return <div className="import-wrap">
    <section className="panel">
      <div className="panel-heading"><div><div className="panel-kicker">CSV DATA IMPORT</div><h2>Select data type</h2><p>Choose the matching template before uploading. Preview and validation run before rows are saved.</p></div>
        <label className="field">Data type<select value={dataType} onChange={event => setDataType(event.target.value as typeof dataType)}><option value="Pipeline inspection">Pipeline inspection</option><option value="Corrosion monitoring" disabled={!canImportMonitoring}>Corrosion monitoring</option></select></label>
      </div>
    </section>
    {dataType === "Pipeline inspection"
      ? <InspectionImport knownAssetIds={knownAssetIds} canImport={canImport} onImported={onInspectionImported} />
      : <MonitoringImport knownAssetIds={knownAssetIds} onImported={onMonitoringImported} />}
  </div>;
}
