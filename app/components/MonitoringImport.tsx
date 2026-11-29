"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileSpreadsheet, Upload, X } from "lucide-react";
import { validateMonitoringCsv, type MonitoringParseResult } from "../lib/monitoring-import";

type HistoryItem = { id: string; dataType: string; fileName: string; uploadedBy: string; totalRows: number; imported: number; failed: number; duplicates: number; createdAt: string; errors: { row: number; message: string }[] };

export default function MonitoringImport({ knownAssetIds, onImported }: { knownAssetIds: string[]; onImported?: (count: number) => void }) {
  const [fileName, setFileName] = useState("");
  const [fileText, setFileText] = useState("");
  const [uploadedBy, setUploadedBy] = useState("");
  const [result, setResult] = useState<MonitoringParseResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const importable = useMemo(() => result?.rows.filter(row => row.clean).map(row => row.clean!) ?? [], [result]);
  const failures = result?.rows.filter(row => row.status === "error") ?? [];

  const loadHistory = useCallback(async () => {
    const response = await fetch("/api/import-history", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok || !payload.success) throw new Error(payload.message ?? "Unable to load import history.");
    setHistory(payload.records as HistoryItem[]);
  }, []);

  useEffect(() => { void loadHistory().catch(cause => setError(cause instanceof Error ? cause.message : "Unable to load import history.")); }, [loadHistory]);

  const selectFile = async (file?: File) => {
    if (!file) return;
    if (file.size > 5_000_000) { setError("CSV files are limited to 5 MB."); return; }
    const text = await file.text();
    setFileName(file.name);
    setFileText(text);
    setError("");
    setResult(validateMonitoringCsv(text, knownAssetIds));
    try { await loadHistory(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load import history."); }
  };

  const reset = () => { setResult(null); setFileName(""); setFileText(""); if (inputRef.current) inputRef.current.value = ""; };

  const save = async () => {
    if (!result) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/monitoring/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          records: importable,
          csvText: fileText,
          fileName,
          uploadedBy,
          rowCount: result.rows.length,
          validationErrors: failures.map(row => ({ row: row.line, message: row.issues.map(issue => issue.message).join("; ") })),
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message ?? "Monitoring import failed.");
      setError(payload.historyWarning || (payload.failed ? `${payload.imported} imported; ${payload.failed} failed. ${payload.errors?.[0]?.message ?? "See import history."}` : ""));
      await loadHistory();
      onImported?.(payload.imported);
      reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to import monitoring records.");
    } finally { setSaving(false); }
  };

  return <div className="import-wrap">
    <section className="panel">
      <div className="panel-heading"><div><div className="panel-kicker">CORROSION MONITORING CSV</div><h2>Import coupon and inhibitor readings</h2><p>Units are converted to grams, litres, and litres per day before saving to Neon.</p></div>
        <a className="button button-outline" href="/templates/corrosion_monitoring_template.csv" download><Download size={15} /> Download template</a>
      </div>
      <label className="dropzone" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void selectFile(event.dataTransfer.files?.[0]); }}>
        <Upload size={22} /><strong>{fileName || "Click to choose a CSV file, or drop it here"}</strong>
        <small>Columns: asset_id, reading_date, coupon_id, coupon_initial, coupon_initial_unit, coupon_final, coupon_final_unit, exposure_days, injected_l, injection_rate, injection_rate_unit</small>
        <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={event => void selectFile(event.target.files?.[0])} />
      </label>
      <label className="field">Uploaded by (audit label)<input maxLength={120} value={uploadedBy} onChange={event => setUploadedBy(event.target.value)} placeholder="Enter your name" /></label>
      {result?.fileErrors.map(message => <div className="import-error" key={message}>{message}</div>)}
      {error && <div className="sync-error" role="alert">{error}</div>}
    </section>

    {result && result.rows.length > 0 && <section className="panel table-panel">
      <div className="panel-heading table-heading"><div><div className="panel-kicker">VALIDATION RESULT</div><h2>{result.rows.length} rows checked</h2><p>Rows with errors are skipped. Unit conversions are previewed in the canonical units.</p></div>
        <div className="welcome-actions"><button className="button button-quiet" onClick={reset}><X size={15} /> Clear</button><button className="button button-primary" disabled={saving || (!importable.length && !failures.length)} onClick={() => void save()}><FileSpreadsheet size={16} /> {saving ? "Importing…" : `Import ${importable.length} valid row${importable.length === 1 ? "" : "s"}`}</button></div>
      </div>
      <div className="table-scroll"><table><thead><tr><th>LINE</th><th>ASSET</th><th>DATE</th><th>COUPON</th><th>INITIAL (G)</th><th>RETRIEVED (G)</th><th>EXPOSURE (D)</th><th>INJECTION (L/DAY)</th><th>STATUS / ISSUES</th></tr></thead><tbody>
        {result.rows.map(row => <tr key={row.line}><td>{row.line}</td><td>{row.raw.asset_id}</td><td>{row.raw.reading_date}</td><td>{row.raw.coupon_id}</td><td className="numeric">{row.clean?.couponInitialG ?? row.raw.coupon_initial}</td><td className="numeric">{row.clean?.couponFinalG ?? row.raw.coupon_final}</td><td className="numeric">{row.raw.exposure_days}</td><td className="numeric">{row.clean?.injectionRateLpd ?? row.raw.injection_rate}</td><td><span className={`status-pill ${row.status === "error" ? "critical" : "healthy"}`}><i />{row.status}</span>{row.issues.map((issue, index) => <div key={index} className="issue-error">{issue.message}</div>)}</td></tr>)}
      </tbody></table></div>
    </section>}

    <section className="panel table-panel"><div className="panel-heading"><div><div className="panel-kicker">IMPORT AUDIT</div><h2>Recent import history</h2></div></div><div className="table-scroll"><table><thead><tr><th>TIME</th><th>TYPE</th><th>FILE</th><th>UPLOADED BY</th><th>ROWS</th><th>IMPORTED</th><th>FAILED</th><th>DUPLICATES</th><th>ERRORS</th></tr></thead><tbody>{history.map(item => <tr key={item.id}><td>{new Date(item.createdAt).toLocaleString()}</td><td>{item.dataType}</td><td>{item.fileName}</td><td>{item.uploadedBy}</td><td>{item.totalRows}</td><td>{item.imported}</td><td>{item.failed}</td><td>{item.duplicates}</td><td>{item.errors?.length ? item.errors.map(issue => `Row ${issue.row}: ${issue.message}`).join(" · ") : "—"}</td></tr>)}</tbody></table>{!history.length && <div className="empty-state">No imports have been recorded yet.</div>}</div></section>
  </div>;
}
