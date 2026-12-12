"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, FileSpreadsheet, Info, Printer, X } from "lucide-react";
import { ALERT_LEVELS, attachReviews, countByStatus, evaluateAlerts, filterAlerts, type AlertLevel, type ReviewStatus } from "../lib/alerts";
import { CONDITION_RULE, buildAssetConditions } from "../lib/condition";
import { formatDate } from "../lib/dates";
import { buildReportCsv, reportFilename, summarizePrograms, summarizeProduction, type ReportAssetRow, type WorkProgramRow } from "../lib/report-csv";
import type { RegisteredAsset } from "../lib/types";
import { useAlertReviews } from "../lib/useAlertReviews";
import { useAllInspections } from "../lib/useAllInspections";
import { useMonitoringStore } from "../lib/useMonitoringStore";
import { useProductionSource } from "../lib/useSources";
import { useWorkPrograms } from "../lib/useWorkPrograms";
import { LevelPill, ReviewPill, formatDateTime } from "./AlertPills";

type Props = {
  assets: RegisteredAsset[];
  assetsLoading: boolean;
  assetsError: string;
  department: string;
  canExport: boolean;
  notify: (message: string) => void;
  onOpenAsset: (assetId: string) => void;
};

export default function ReportsView({ assets, assetsLoading, assetsError, department, canExport, notify, onOpenAsset }: Props) {
  const lookup = useMemo(() => assets.map(a => ({ id: a.id, nominalThickness: a.nominalThickness ?? null })), [assets]);
  const insp = useAllInspections(lookup);
  const prod = useProductionSource(notify);
  const monitoring = useMonitoringStore();
  const reviewStore = useAlertReviews();
  const work = useWorkPrograms();

  const [assetId, setAssetId] = useState("");
  const [level, setLevel] = useState<AlertLevel | "">("");
  const [status, setStatus] = useState<ReviewStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const loading = assetsLoading || !insp.ready || !prod.ready || !monitoring.ready || !reviewStore.ready || !work.ready;
  const rangeInvalid = Boolean(from && to && from > to);
  const scopedAssets = useMemo(() => assets.filter(a => (department === "All departments" || a.department === department) && (!assetId || a.id === assetId)), [assets, department, assetId]);
  const scopedIds = useMemo(() => new Set(scopedAssets.map(a => a.id)), [scopedAssets]);

  const alerts = useMemo(() => {
    const evaluated = attachReviews(evaluateAlerts(insp.records, scopedAssets, CONDITION_RULE, { from: from || undefined, to: to || undefined }), reviewStore.reviews);
    return filterAlerts(evaluated, { level, status });
  }, [insp.records, scopedAssets, from, to, level, status, reviewStore.reviews]);
  const totals = useMemo(() => countByStatus(alerts), [alerts]);

  const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
  const assetRows = useMemo<ReportAssetRow[]>(() => {
    if (rangeInvalid) return [];
    const records = insp.records.filter(r => scopedIds.has(r.assetId) && inRange(r.date));
    return buildAssetConditions(records, scopedAssets).map(c => ({
      assetId: c.asset.id, assetName: c.asset.name, department: c.asset.department, condition: c.condition,
      wallLossPct: c.wallLossPct, latestInspection: c.latestDate, note: c.note,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insp.records, scopedIds, scopedAssets, from, to, rangeInvalid]);
  const productionRows = useMemo(() => rangeInvalid ? [] : summarizeProduction(prod.state.records.filter(r => scopedIds.has(r.assetId) && inRange(r.date))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prod.state.records, scopedIds, from, to, rangeInvalid]);
  const monitoringRows = useMemo(() => rangeInvalid ? [] : monitoring.records.filter(r => scopedIds.has(r.assetId) && inRange(r.date)).sort((a, b) => b.date.localeCompare(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monitoring.records, scopedIds, from, to, rangeInvalid]);

  const programRows = useMemo<WorkProgramRow[]>(
    () => work.programs.filter(p => scopedIds.has(p.assetId)).map(p => ({
      assetId: p.assetId, assetName: p.assetName, status: p.status, dueDate: p.dueDate, pic: p.pic,
      finding: p.findingDescription, work: p.workDescription, reference: p.findingReference ?? "",
    })),
    [work.programs, scopedIds],
  );
  const programsFor = (id: string) => programRows.filter(p => p.assetId === id);
  const programNote = work.forbidden ? "Work programs are not included because your role cannot read them."
    : work.error ? `Work programs could not be loaded (${work.error}), so follow-up shows review results only.` : "";

  const scopeLines = [
    `Facility type: ${department === "All departments" ? "All" : department}`,
    `Asset: ${assetId || "All"}`,
    `Alert level: ${level || "All"}`,
    `Review status: ${status || "All"}`,
    `Inspection dates: ${from || "start"} to ${to || "latest"}`,
  ];
  const filtersActive = Boolean(assetId || level || status || from || to);
  const clear = () => { setAssetId(""); setLevel(""); setStatus(""); setFrom(""); setTo(""); };

  const exportCsv = () => {
    const csv = buildReportCsv({
      generatedAt: new Date().toISOString(),
      scope: scopeLines,
      rule: `Wall loss: Monitoring >= ${CONDITION_RULE.monitoring}%, Attention >= ${CONDITION_RULE.attention}%, Critical >= ${CONDITION_RULE.critical}% (provisional, requires engineering approval)`,
      assets: assetRows,
      alerts,
      production: productionRows,
      monitoring: monitoringRows,
      workPrograms: programRows,
      notes: [
        ...(programNote ? [programNote] : []),
        ...(reviewStore.error ? ["Review history could not be loaded; all alerts are shown as Open."] : []),
        ...(insp.skippedNoNominal ? [`${insp.skippedNoNominal} imported pipeline readings were not evaluated because the asset register has no nominal thickness.`] : []),
      ],
    });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = reportFilename(new Date());
    link.click();
    URL.revokeObjectURL(url);
    notify("Report exported as CSV with the current filters.");
  };

  const hasData = alerts.length > 0 || assetRows.length > 0;

  return (
    <div className="report-page">
      {assetsError && <div className="sync-error" role="alert">{assetsError}</div>}
      {insp.error && <div className="sync-error" role="alert">Unable to load inspection records from Neon: {insp.error}</div>}
      {insp.pipelineError && <div className="rule-note inline"><AlertTriangle size={15} /><div><strong>Imported pipeline inspections unavailable</strong><span>{insp.pipelineError}</span></div></div>}
      {reviewStore.error && <div className="rule-note inline"><AlertTriangle size={15} /><div><strong>Review history unavailable</strong><span>{reviewStore.error} Alerts are shown as Open in this report.</span></div></div>}

      <section className="panel report-controls">
        <div className="panel-heading">
          <div><div className="panel-kicker">US-18 / REPORTS AND EXPORT</div><h2>Consolidated inspection and corrosion report</h2><p>The preview below is exactly what is exported. Change a filter and both the preview and the files follow.</p></div>
          <div className="pill-row">
            {filtersActive && <button className="button button-quiet" type="button" onClick={clear}><X size={14} /> Clear filters</button>}
            {canExport && <>
              <button className="button button-outline" type="button" onClick={exportCsv} disabled={loading || rangeInvalid}><FileSpreadsheet size={15} /> Export CSV</button>
              <button className="button button-primary" type="button" onClick={() => window.print()} disabled={loading || rangeInvalid}><Printer size={15} /> Save as PDF</button>
            </>}
          </div>
        </div>
        <div className="dashboard-filter-grid alerts-filters">
          <label className="field"><span>Asset</span>
            <select value={assetId} onChange={e => setAssetId(e.target.value)}>
              <option value="">All assets</option>
              {assets.filter(a => department === "All departments" || a.department === department).map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Alert level</span>
            <select value={level} onChange={e => setLevel(e.target.value as AlertLevel | "")}><option value="">All levels</option>{ALERT_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}</select>
          </label>
          <label className="field"><span>Review status</span>
            <select value={status} onChange={e => setStatus(e.target.value as ReviewStatus | "")}><option value="">All statuses</option><option value="Open">Open</option><option value="Reviewed">Reviewed</option></select>
          </label>
          <label className="field"><span>From date</span><input aria-label="Report from date" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
          <label className="field"><span>To date</span><input aria-label="Report to date" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <div className="demo-note" style={{ padding: "0 18px 10px" }}>The “Last N days” selector in the header does not apply to reports; use the date range above.</div>
        {rangeInvalid && <div className="sync-error" role="alert">The start date must be on or before the end date. Nothing is exported until this is fixed.</div>}
        {!canExport && <div className="rule-note inline"><Info size={15} /><div><span>Your role can view this report but cannot export it.</span></div></div>}
      </section>

      <section className="panel report-sheet">
        <div className="report-title">
          <div><div className="panel-kicker">PERUSAHAAN MIGAS BUMN DI KALIMANTAN TIMUR · LAPORAN INTEGRITAS ASET</div><h2>Report preview</h2></div>
          <dl className="report-scope">
            <div><dt>Generated</dt><dd>{formatDateTime(new Date().toISOString())}</dd></div>
            {scopeLines.map(line => { const [k, ...rest] = line.split(": "); return <div key={k}><dt>{k}</dt><dd>{rest.join(": ")}</dd></div>; })}
          </dl>
        </div>
        <div className="rule-note inline"><Info size={15} /><div><strong>Provisional screening rule</strong><span>Wall loss: Monitoring ≥ {CONDITION_RULE.monitoring}%, Attention ≥ {CONDITION_RULE.attention}%, Critical ≥ {CONDITION_RULE.critical}%. Not yet approved by the partner; confirm before operational use.</span></div></div>

        <div className="metric-grid">
          <div className="metric-card"><div className="metric-label">Assets in report</div><div className="metric-value">{loading ? "…" : scopedAssets.length}</div></div>
          <div className="metric-card"><div className="metric-label">Alerts</div><div className="metric-value">{loading ? "…" : alerts.length}</div></div>
          <div className="metric-card"><div className="metric-label">Open</div><div className="metric-value">{loading ? "…" : totals.open}</div></div>
          <div className="metric-card"><div className="metric-label">Reviewed</div><div className="metric-value">{loading ? "…" : totals.reviewed}</div></div>
        </div>

        <h3 className="report-h">Alerts, review results and follow-up</h3>
        <div className="table-scroll"><table>
          <thead><tr><th>ASSET</th><th>LEVEL</th><th>WALL LOSS</th><th>INSPECTED</th><th>REVIEW</th><th>REVIEW NOTE / FOLLOW-UP</th><th className="no-print" /></tr></thead>
          <tbody>{alerts.map(a => (
            <tr key={a.key}>
              <td><div className="asset-name">{a.assetName}</div><div className="asset-id">{a.assetId}</div></td>
              <td><LevelPill level={a.level} /></td>
              <td className="numeric">{a.wallLossPct.toFixed(1)}% at {a.worstTml}</td>
              <td className="date-cell">{formatDate(a.inspectionDate)}</td>
              <td><ReviewPill status={a.status} />{a.reviewer && <div className="asset-id">{a.reviewer} · {formatDateTime(a.reviewedAt)}</div>}</td>
              <td className="wrap-cell">{a.status === "Reviewed" ? a.note || "Reviewed" : "Pending review"}{programsFor(a.assetId).length > 0 && <div className="asset-id">Work programs: {summarizePrograms(programsFor(a.assetId))}</div>}</td>
              <td className="row-actions no-print"><button className="mini-button" type="button" onClick={() => onOpenAsset(a.assetId)}>Asset detail <ArrowRight size={12} /></button></td>
            </tr>))}
          </tbody>
        </table>
        {!alerts.length && <div className="empty-state">{loading ? "Loading report…" : rangeInvalid ? "The start date must be on or before the end date." : "No alerts match these filters. Either no asset meets a threshold, or every match was filtered out."}</div>}</div>

        <h3 className="report-h">Follow-up work programs</h3>
        <div className="table-scroll"><table>
          <thead><tr><th>ASSET</th><th>STATUS</th><th>DUE</th><th>PIC</th><th>FINDING</th><th>WORK TO BE DONE</th></tr></thead>
          <tbody>{programRows.map((p, i) => <tr key={`${p.assetId}-${i}`}><td><div className="asset-name">{p.assetName}</div><div className="asset-id">{p.assetId}</div></td><td>{p.status}</td><td className="date-cell">{formatDate(p.dueDate)}</td><td>{p.pic}</td><td className="wrap-cell">{p.finding}</td><td className="wrap-cell">{p.work}</td></tr>)}</tbody>
        </table>
        {!programRows.length && <div className="empty-state">{loading ? "Loading…" : programNote || "No work programs exist for the assets in this report."}</div>}</div>

        <h3 className="report-h">Asset summary</h3>
        <div className="table-scroll"><table>
          <thead><tr><th>ASSET</th><th>FACILITY TYPE</th><th>CONDITION</th><th className="num-h">WORST WALL LOSS</th><th>LATEST INSPECTION</th><th>BASIS</th></tr></thead>
          <tbody>{assetRows.map(r => <tr key={r.assetId}><td><div className="asset-name">{r.assetName}</div><div className="asset-id">{r.assetId}</div></td><td>{r.department}</td><td>{r.condition}</td><td className="numeric">{r.wallLossPct === null ? "—" : `${r.wallLossPct.toFixed(1)}%`}</td><td className="date-cell">{r.latestInspection ? formatDate(r.latestInspection) : "—"}</td><td className="wrap-cell">{r.note}</td></tr>)}</tbody>
        </table>
        {!assetRows.length && <div className="empty-state">{loading ? "Loading…" : "No assets match these filters."}</div>}</div>

        <h3 className="report-h">Production summary</h3>
        <div className="table-scroll"><table>
          <thead><tr><th>ASSET</th><th className="num-h">READINGS</th><th>LATEST</th><th className="num-h">AVG PRESSURE (BAR)</th><th className="num-h">LATEST OIL (BOPD)</th></tr></thead>
          <tbody>{productionRows.map(p => <tr key={p.assetId}><td>{p.assetId}</td><td className="numeric">{p.readings}</td><td className="date-cell">{formatDate(p.latestDate)}</td><td className="numeric">{p.avgPressure.toFixed(1)}</td><td className="numeric">{p.latestOil.toFixed(0)}</td></tr>)}</tbody>
        </table>{!productionRows.length && <div className="empty-state">{loading ? "Loading…" : "No production readings in this scope."}</div>}</div>

        <h3 className="report-h">Corrosion monitoring readings</h3>
        <div className="table-scroll"><table>
          <thead><tr><th>DATE</th><th>ASSET</th><th>COUPON</th><th className="num-h">LOSS RATE (MG/DAY)</th><th>INHIBITOR</th><th className="num-h">INJ. RATE (L/DAY)</th></tr></thead>
          <tbody>{monitoringRows.slice(0, 25).map(m => {
            const hasCouponLossData = m.couponInitialG !== null && m.couponFinalG !== null && m.exposureDays !== null && m.exposureDays > 0;
            const couponLossRate = hasCouponLossData
              ? (((m.couponInitialG! - m.couponFinalG!) * 1000) / m.exposureDays!).toFixed(2)
              : "—";
            return <tr key={m.id}>
              <td className="date-cell">{formatDate(m.date)}</td><td>{m.assetId}</td><td>{m.couponId || "—"}</td>
              <td className="numeric">{couponLossRate}</td><td>{m.inhibitor || "—"}</td>
              <td className="numeric">{m.injectionRateLpd === null ? "—" : m.injectionRateLpd.toFixed(1)}</td>
            </tr>;
          })}</tbody>
        </table>
        {monitoringRows.length > 25 && <div className="demo-note">Showing the newest 25 of {monitoringRows.length} readings here; the CSV contains all of them.</div>}
        {!monitoringRows.length && <div className="empty-state">{loading ? "Loading…" : "No monitoring readings in this scope."}</div>}</div>

        {!loading && !hasData && !rangeInvalid && <div className="empty-state">There is nothing to report for the selected filters.</div>}
        <p className="demo-note">Follow-up combines the alert review result with the work programs linked to each asset. Data comes from Neon; SAP PM and Direct Viewer connectors are not configured.</p>
      </section>
    </div>
  );
}
