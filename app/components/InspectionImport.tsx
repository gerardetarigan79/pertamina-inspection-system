"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileSpreadsheet, Upload, X, Plus } from "lucide-react";
import { validateInspectionCsv, type CleanRecord, type ParseResult, type RowStatus } from "../lib/inspection-import";
type StoredPipelineInspection = {
  assetId: string;
  date: string;
  method: string;
  thicknessMm: number | string;
  pressureBar: number | string | null;
  inspector: string;
  remarks?: string | null;
};

type Props = {
  knownAssetIds: string[]; // from the asset register
  onImported?: (count: number, records: CleanRecord[]) => void;
  canImport?: boolean;
};
type ImportHistory = { id: string; dataType: string; fileName: string; uploadedBy: string; totalRows: number; imported: number; failed: number; duplicates: number; createdAt: string; errors: { row: number; message: string }[] };

const PILL: Record<RowStatus, { cls: string; label: string }> = {
  valid: { cls: "healthy", label: "Valid" },
  warning: { cls: "attention", label: "Warning" },
  error: { cls: "critical", label: "Error" },
};

export default function InspectionImport({ knownAssetIds, onImported, canImport = false }: Props) {
  const [fileName, setFileName] = useState("");
  const [fileText, setFileText] = useState("");
  const [result, setResult] = useState<ParseResult | null>(null);
  const [filter, setFilter] = useState<"all" | RowStatus>("all");
  const [imported, setImported] = useState<CleanRecord[]>([]);
  const [importedError, setImportedError] = useState("");
  const [importedLoading, setImportedLoading] = useState(true);
  const [history, setHistory] = useState<ImportHistory[]>([]);
  const [manual, setManual] = useState({ assetId: "", inspectionDate: "", method: "UT", thicknessMm: "", pressureBar: "", inspector: "", remarks: "" });
  const [savingManual, setSavingManual] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const refreshImported = useCallback(async () => {
    const response = await fetch("/api/pipeline-inspections", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok || !payload.success || !Array.isArray(payload.records)) throw new Error(payload.message ?? "Unable to load pipeline inspections from Neon.");
    const records = payload.records as StoredPipelineInspection[];
    setImported(records.map((r) => ({ assetId: r.assetId, inspectionDate: r.date, method: r.method, thicknessMm: Number(r.thicknessMm), pressureBar: r.pressureBar == null ? null : Number(r.pressureBar), inspector: r.inspector, remarks: r.remarks ?? "" })));
    if (canImport) {
      const historyResponse = await fetch("/api/import-history", { cache: "no-store" });
      const historyPayload = await historyResponse.json();
      if (!historyResponse.ok || !historyPayload.success) throw new Error(historyPayload.message ?? "Unable to load import history.");
      setHistory(historyPayload.records as ImportHistory[]);
    }
  }, [canImport]);

  useEffect(() => {
    void refreshImported()
      .catch(error => setImportedError(error instanceof Error ? error.message : "Unable to load pipeline inspections."))
      .finally(() => setImportedLoading(false));
  }, [refreshImported]);

  const handleFile = async (file?: File) => {
    if (!file) return;
    if (file.size > 5_000_000) { setImportedError("CSV files are limited to 5 MB."); return; }
    const text = await file.text();
    setFileName(file.name);
    setFileText(text);
    setFilter("all");
    setResult(validateInspectionCsv(text, knownAssetIds));
  };

  const reset = () => { setResult(null); setFileName(""); setFileText(""); if (inputRef.current) inputRef.current.value = ""; };

  const counts = useMemo(() => {
    const rows = result?.rows ?? [];
    return {
      total: rows.length,
      valid: rows.filter(r => r.status === "valid").length,
      warning: rows.filter(r => r.status === "warning").length,
      error: rows.filter(r => r.status === "error").length,
    };
  }, [result]);

  const importable = (result?.rows ?? []).filter(r => r.clean).map(r => r.clean!);
  const visible = (result?.rows ?? []).filter(r => filter === "all" || r.status === filter);

  const doImport = async () => {
    try {
      const response = await fetch("/api/pipeline-inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: fileText, records: importable, fileName, rowCount: counts.total, validationErrors: (result?.rows ?? []).filter(row => row.status === "error").map(row => ({ row: row.line, message: row.issues.filter(issue => issue.level === "error").map(issue => issue.message).join("; ") })) }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message ?? "Import failed.");
      await refreshImported();
      setImportedError(payload.historyWarning || (payload.failed ? `${payload.imported} imported; ${payload.failed} failed (${payload.duplicates} duplicates). First issue: ${payload.errors?.[0]?.message ?? "See import history."}` : ""));
      onImported?.(payload.imported, importable);
      reset();
    } catch (error) {
      setImportedError(error instanceof Error ? error.message : "Unable to save records to Neon.");
    }
  };

  const saveManual = async (event: React.FormEvent) => {
    event.preventDefault();
    const thicknessMm = Number(manual.thicknessMm), pressureBar = manual.pressureBar === "" ? null : Number(manual.pressureBar);
    if (!manual.assetId || !manual.inspectionDate || !manual.inspector.trim() || !Number.isFinite(thicknessMm) || thicknessMm <= 0 || (pressureBar !== null && (!Number.isFinite(pressureBar) || pressureBar < 0))) {
      setImportedError("Complete the required fields with valid thickness and pressure values."); return;
    }
    setSavingManual(true);
    try {
      const response = await fetch("/api/pipeline-inspections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: "Manual inspection entry", records: [{ assetId: manual.assetId, inspectionDate: manual.inspectionDate, method: manual.method, thicknessMm, pressureBar, inspector: manual.inspector.trim(), remarks: manual.remarks }] }) });
      const payload = await response.json();
      if (!response.ok || !payload.success || !payload.imported) throw new Error(payload.errors?.[0]?.message ?? payload.message ?? "Unable to save inspection.");
      await refreshImported(); setImportedError(""); setManual({ assetId: "", inspectionDate: "", method: "UT", thicknessMm: "", pressureBar: "", inspector: "", remarks: "" });
      onImported?.(1, [{ assetId: manual.assetId, inspectionDate: manual.inspectionDate, method: manual.method, thicknessMm, pressureBar, inspector: manual.inspector.trim(), remarks: manual.remarks }]);
    } catch (error) { setImportedError(error instanceof Error ? error.message : "Unable to save inspection."); }
    finally { setSavingManual(false); }
  };

  return (
    <div className="import-wrap">
      {canImport ? <section className="panel">
        <div className="panel-heading">
          <div>
            <div className="panel-kicker">PIPELINE INSPECTION</div>
            <h2>Import inspection records</h2>
            <p>Upload a CSV. Every row is checked (Asset ID, units, dates) before anything is imported.</p>
          </div>
          <a className="button button-outline" href="/templates/pipeline_inspection_template.csv" download>
            <Download size={15} /> Download template
          </a>
        </div>

        <label
          className="dropzone"
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
        >
          <Upload size={22} />
          <strong>{fileName || "Click to choose a CSV file, or drop it here"}</strong>
          <small>Columns: asset_id, inspection_date, method, measured_thickness, thickness_unit, pressure, pressure_unit, inspector, remarks</small>
          <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={e => handleFile(e.target.files?.[0])} />
        </label>

        {result?.fileErrors.map(msg => <div className="import-error" key={msg}>{msg}</div>)}
        {importedLoading && <div className="empty-state">Loading previously stored pipeline inspections from Neon…</div>}
        {importedError && <div className="sync-error" role="alert">{importedError}</div>}
      </section> : <section className="panel">
        <div className="panel-heading">
          <div><div className="panel-kicker">PIPELINE INSPECTION</div><h2>Pipeline inspection records</h2>
            <p>Your role allows you to view these records but not import or change them.</p>
          </div>
        </div>
        {importedLoading && <div className="empty-state">Loading pipeline inspections from Neon…</div>}
        {importedError && <div className="sync-error" role="alert">{importedError}</div>}
      </section>}

      {canImport && <section className="panel form-panel">
        <div className="panel-heading"><div><div className="panel-kicker">MANUAL RECORD</div><h2>Add an inspection without CSV</h2><p>Required fields are checked again by the server before saving.</p></div><button className="button button-outline" type="button" onClick={() => setShowManual(value => !value)}>{showManual ? "Close" : "New record"}</button></div>
        {showManual && <form className="form-grid" onSubmit={saveManual}>
          <label className="field">Asset<select required value={manual.assetId} onChange={e => setManual({ ...manual, assetId: e.target.value })}><option value="">Select a pipeline asset</option>{knownAssetIds.filter(id => id.startsWith("PHM-PL-")).map(id => <option key={id}>{id}</option>)}</select></label>
          <label className="field">Inspection date<input type="date" required value={manual.inspectionDate} onChange={e => setManual({ ...manual, inspectionDate: e.target.value })} /></label>
          <label className="field">Method<select value={manual.method} onChange={e => setManual({ ...manual, method: e.target.value })}>{["UT", "MFL", "ILI", "RT", "VISUAL"].map(method => <option key={method}>{method}</option>)}</select></label>
          <label className="field">Thickness (mm)<input type="number" min="0.01" max="100" step="0.01" required value={manual.thicknessMm} onChange={e => setManual({ ...manual, thicknessMm: e.target.value })} /></label>
          <label className="field">Pressure (bar)<input type="number" min="0" max="500" step="0.01" value={manual.pressureBar} onChange={e => setManual({ ...manual, pressureBar: e.target.value })} /></label>
          <label className="field">Inspector<input maxLength={120} required value={manual.inspector} onChange={e => setManual({ ...manual, inspector: e.target.value })} /></label>
          <label className="field">Remarks<input maxLength={2000} value={manual.remarks} onChange={e => setManual({ ...manual, remarks: e.target.value })} /></label>
          <div className="form-actions"><button className="button button-primary" disabled={savingManual}><Plus size={15} />{savingManual ? "Saving…" : "Save inspection"}</button></div>
        </form>}
      </section>}

      {canImport && result && result.rows.length > 0 && (
        <section className="panel table-panel">
          <div className="panel-heading table-heading">
            <div>
              <div className="panel-kicker">VALIDATION RESULT</div>
              <h2>{counts.total} rows checked</h2>
              <p>Rows with errors are skipped. Warnings are imported but worth a look.</p>
            </div>
            <div className="welcome-actions">
              <button className="button button-quiet" onClick={reset}><X size={15} /> Clear</button>
              <button className="button button-primary" disabled={importable.length === 0 && counts.error === 0} onClick={doImport}>
                <FileSpreadsheet size={16} /> Record {importable.length} valid row{importable.length === 1 ? "" : "s"}
              </button>
            </div>
          </div>

          <div className="table-toolbar">
            {(["all", "valid", "warning", "error"] as const).map(f => (
              <button key={f} className={`toolbar-filter ${filter === f ? "chip-active" : ""}`} onClick={() => setFilter(f)}>
                {f === "all" ? `All (${counts.total})` : `${PILL[f].label} (${counts[f]})`}
              </button>
            ))}
          </div>

          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>LINE</th><th>ASSET ID</th><th>DATE</th><th>METHOD</th><th>THICKNESS</th><th>PRESSURE</th><th>STATUS</th><th>ISSUES</th></tr>
              </thead>
              <tbody>
                {visible.map(r => (
                  <tr key={r.line}>
                    <td className="numeric">{r.line}</td>
                    <td><span className="asset-name">{r.raw.asset_id || "—"}</span></td>
                    <td>{r.raw.inspection_date}</td>
                    <td>{r.raw.method}</td>
                    <td className="numeric">{r.raw.measured_thickness} {r.raw.thickness_unit}</td>
                    <td className="numeric">{r.raw.pressure ? `${r.raw.pressure} ${r.raw.pressure_unit}` : "—"}</td>
                    <td><span className={`status-pill ${PILL[r.status].cls}`}><i />{PILL[r.status].label}</span></td>
                    <td className="issue-cell">
                      {r.issues.length === 0 ? "—" : r.issues.map((i, k) => (
                        <div key={k} className={i.level === "error" ? "issue-error" : "issue-warning"}>{i.message}</div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!canImport && !importedLoading && !importedError && imported.length === 0 && (
        <section className="panel"><div className="empty-state">No pipeline inspection records are currently available.</div></section>
      )}

      {imported.length > 0 && (
        <section className="panel table-panel">
          <div className="panel-heading table-heading">
            <div>
              <div className="panel-kicker">IMPORTED TO NEON</div>
              <h2>{imported.length} records in the shared database</h2>
              <p>Thickness is normalised to mm and pressure to bar.</p>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead><tr><th>ASSET ID</th><th>DATE</th><th>METHOD</th><th>THICKNESS (mm)</th><th>PRESSURE (bar)</th><th>INSPECTOR</th></tr></thead>
              <tbody>
                {imported.map((r, i) => (
                  <tr key={i}>
                    <td><span className="asset-name">{r.assetId}</span></td>
                    <td>{r.inspectionDate}</td><td>{r.method}</td>
                    <td className="numeric">{r.thicknessMm}</td>
                    <td className="numeric">{r.pressureBar ?? "—"}</td>
                    <td>{r.inspector}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {canImport && <section className="panel table-panel"><div className="panel-heading"><div><div className="panel-kicker">IMPORT AUDIT</div><h2>Recent import history</h2><p>Most recent 100 import attempts, including row level failures and duplicates.</p></div></div><div className="table-scroll"><table><thead><tr><th>TIME</th><th>TYPE</th><th>FILE</th><th>UPLOADED BY</th><th>ROWS</th><th>IMPORTED</th><th>FAILED</th><th>DUPLICATES</th><th>ERRORS</th></tr></thead><tbody>{history.map(item => <tr key={item.id}><td>{new Date(item.createdAt).toLocaleString()}</td><td>{item.dataType}</td><td>{item.fileName}</td><td>{item.uploadedBy}</td><td>{item.totalRows}</td><td>{item.imported}</td><td>{item.failed}</td><td>{item.duplicates}</td><td>{item.errors?.length ? item.errors.map(issue => `Row ${issue.row}: ${issue.message}`).join(" · ") : "—"}</td></tr>)}</tbody></table>{!history.length && !importedLoading && <div className="empty-state">No import attempts recorded yet. Apply migrations 006 and 007 to enable history.</div>}</div></section>}
    </div>
  );
}
