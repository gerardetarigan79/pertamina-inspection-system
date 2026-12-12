"use client";

import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, FileSpreadsheet, Info, Printer, Search, X, XCircle } from "lucide-react";
import {
  FIT_STATUSES, LIFE_BUCKETS, PROVISIONAL_RULE, assessAssets, compareUrgency, formatRemainingLife, summarizeAssessments,
  type AssetAssessment, type FitStatus, type LifeBucket,
} from "../lib/assessment";
import { APP_TODAY, formatDate } from "../lib/dates";
import { assessmentFilename, buildAssessmentCsv } from "../lib/report-csv";
import type { RegisteredAsset } from "../lib/types";
import { useAllInspections } from "../lib/useAllInspections";
import { formatDateTime } from "./AlertPills";

type Props = {
  assets: RegisteredAsset[];
  assetsLoading: boolean;
  assetsError: string;
  department: string;
  canExport: boolean;
  notify: (message: string) => void;
  onOpenAsset: (assetId: string) => void;
  initialFilter: FitStatus | "";
};

const fmt = (n: number | null, digits: number) => (n === null || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const pillClass = (fit: FitStatus) => (fit === "Fit for purpose" ? "fit" : fit === "Not fit for purpose" ? "notfit" : "na");

function FitPill({ fit }: { fit: FitStatus }) {
  return <span className={`fit-pill ${pillClass(fit)}`}><i />{fit}</span>;
}

export default function AssessmentView({ assets, assetsLoading, assetsError, department, canExport, notify, onOpenAsset, initialFilter }: Props) {
  const lookup = useMemo(() => assets.map(a => ({ id: a.id, nominalThickness: a.nominalThickness ?? null })), [assets]);
  const insp = useAllInspections(lookup);
  const [status, setStatus] = useState<FitStatus | "">(initialFilter);
  const [bucket, setBucket] = useState<LifeBucket | "">("");
  const [query, setQuery] = useState("");
  const [pick, setPick] = useState("");

  const refs = useMemo(
    () => assets.filter(a => department === "All departments" || a.department === department)
      .map(a => ({ id: a.id, name: a.name, area: a.area, department: a.department, type: a.type })),
    [assets, department],
  );
  const all = useMemo(() => assessAssets(insp.records, refs, { asOf: APP_TODAY }).sort(compareUrgency), [insp.records, refs]);
  const summary = useMemo(() => summarizeAssessments(all), [all]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(a =>
      (!status || a.fit === status) && (!bucket || a.lifeBucket === bucket) &&
      (!q || a.assetId.toLowerCase().includes(q) || a.assetName.toLowerCase().includes(q)));
  }, [all, status, bucket, query]);
  const selected: AssetAssessment | undefined = rows.find(a => a.assetId === pick) ?? rows[0];

  const loading = assetsLoading || !insp.ready;
  const filtersActive = Boolean(status || bucket || query);
  const year = APP_TODAY.slice(0, 4);
  const clear = () => { setStatus(""); setBucket(""); setQuery(""); };
  const assumptions = [
    `Minimum allowable thickness (t-min) is ${Math.round(PROVISIONAL_RULE.minAllowableFraction * 100)}% of the nominal thickness, because the asset register holds no t-min. This is provisional and requires approval by the partner.`,
    "Fit for purpose: the lowest measured thickness at the latest inspection is above t-min. At or below t-min is not fit for purpose.",
    "Remaining life = (lowest thickness − t-min) ÷ worst measured corrosion rate. It is a screening estimate, not a fitness-for-service calculation.",
    `“Inspected this year” means at least one inspection record dated in ${year} (calendar year).`,
    "An asset without a usable nominal and measured thickness is Not assessed; nothing is guessed.",
  ];
  const scopeLines = [
    `Facility type: ${department === "All departments" ? "All" : department}`,
    `Conclusion: ${status || "All"}`,
    `Remaining life band: ${bucket || "All"}`,
    ...(query.trim() ? [`Search: ${query.trim()}`] : []),
  ];

  const exportCsv = () => {
    const csv = buildAssessmentCsv({ generatedAt: new Date().toISOString(), scope: scopeLines, assumptions, summary: summarizeAssessments(rows), assessments: rows });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = assessmentFilename(new Date());
    link.click();
    URL.revokeObjectURL(url);
    notify("Assessment report exported as CSV with the current filters.");
  };

  const emptyText = loading ? "Loading assessment…"
    : !all.length ? "No assets are registered for this facility type."
    : "No assets match these filters.";

  return (
    <div className="report-page">
      {assetsError && <div className="sync-error" role="alert">{assetsError}</div>}
      {insp.error && <div className="sync-error" role="alert">Unable to load inspection records from Neon: {insp.error}</div>}
      {insp.pipelineError && <div className="rule-note inline"><Info size={15} /><div><strong>Imported pipeline inspections unavailable</strong><span>{insp.pipelineError}</span></div></div>}

      <div className="rule-note">
        <Info size={15} />
        <div>
          <strong>How conclusions are reached (provisional; requires partner approval)</strong>
          <ul className="assumption-list">{assumptions.map(line => <li key={line}>{line}</li>)}</ul>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-card"><div className="metric-label">Assets assessed</div><div className="metric-value">{loading ? "…" : summary.total}</div></div>
        <div className="metric-card"><div className="metric-label">Fit for purpose</div><div className="metric-value">{loading ? "…" : summary.fit}</div></div>
        <div className="metric-card"><div className="metric-label">Not fit for purpose</div><div className="metric-value">{loading ? "…" : summary.notFit}</div></div>
        <div className="metric-card"><div className="metric-label">Not assessed</div><div className="metric-value">{loading ? "…" : summary.notAssessed}</div></div>
      </div>

      <section className="panel report-controls no-print">
        <div className="panel-heading">
          <div><div className="panel-kicker">ASSESSMENT</div><h2>Fit-for-purpose assessment</h2><p>Most urgent first. The Dashboard shows the totals of this table.</p></div>
          <div className="pill-row">
            {filtersActive && <button className="button button-quiet" type="button" onClick={clear}><X size={14} /> Clear filters</button>}
            {canExport && <>
              <button className="button button-outline" type="button" onClick={exportCsv} disabled={loading}><FileSpreadsheet size={15} /> Export CSV</button>
              <button className="button button-primary" type="button" onClick={() => window.print()} disabled={loading}><Printer size={15} /> Save as PDF</button>
            </>}
          </div>
        </div>
        <div className="chip-row" role="group" aria-label="Filter by conclusion">
          <button type="button" className={`chip-filter ${status === "" ? "active" : ""}`} aria-pressed={status === ""} onClick={() => setStatus("")}>All ({loading ? "…" : summary.total})</button>
          {FIT_STATUSES.map(s => (
            <button key={s} type="button" className={`chip-filter ${pillClass(s)} ${status === s ? "active" : ""}`} aria-pressed={status === s} onClick={() => setStatus(status === s ? "" : s)}>
              {s} ({loading ? "…" : s === "Fit for purpose" ? summary.fit : s === "Not fit for purpose" ? summary.notFit : summary.notAssessed})
            </button>
          ))}
        </div>
        <div className="assessment-filters">
          <div className="search-box"><Search size={15} /><input placeholder="Search asset name or ID..." value={query} onChange={e => setQuery(e.target.value)} />{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={14} /></button>}</div>
          <label className="field"><span>Remaining life</span>
            <select value={bucket} onChange={e => setBucket(e.target.value as LifeBucket | "")}>
              <option value="">All bands</option>
              {LIFE_BUCKETS.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
        </div>
        {!canExport && <div className="rule-note inline"><Info size={15} /><div><span>Your role can view the assessment but cannot export it.</span></div></div>}
      </section>

      <section className="panel report-sheet">
        <div className="report-title">
          <div><div className="panel-kicker">PERUSAHAAN MIGAS BUMN DI KALIMANTAN TIMUR · LAPORAN PENILAIAN ASET</div><h2>Assessment results</h2></div>
          <dl className="report-scope">
            <div><dt>Generated</dt><dd>{formatDateTime(new Date().toISOString())}</dd></div>
            {scopeLines.map(line => { const [k, ...rest] = line.split(": "); return <div key={k}><dt>{k}</dt><dd>{rest.join(": ")}</dd></div>; })}
          </dl>
        </div>
        <div className="table-scroll"><table>
          <thead><tr><th>ASSET / ASSET ID</th><th>LAST INSPECTION</th><th className="num-h">LOWEST (MM)</th><th className="num-h">MIN ALLOWABLE (MM)</th><th className="num-h">WALL LOSS</th><th className="num-h">RATE (MM/YR)</th><th className="num-h">REMAINING LIFE</th><th>CONCLUSION</th><th className="no-print" /></tr></thead>
          <tbody>{rows.map(a => (
            <tr key={a.assetId} className={`clickable ${selected?.assetId === a.assetId ? "row-selected" : ""}`} tabIndex={0} aria-selected={selected?.assetId === a.assetId}
              onClick={() => setPick(a.assetId)} onKeyDown={e => { if (e.key === "Enter") setPick(a.assetId); }}>
              <td><div className="asset-name">{a.assetName}</div><div className="asset-id">{a.assetId} · {a.department}</div></td>
              <td className="date-cell">{a.latestInspectionDate ? formatDate(a.latestInspectionDate) : "No data"}{a.inspectedThisYear && <div className="asset-id">inspected {year}</div>}</td>
              <td className="numeric strong-cell">{fmt(a.lowestThicknessMm, 2)}</td>
              <td className="numeric">{fmt(a.minAllowableMm, 2)}{a.minAllowableSource === "provisional" && <div className="asset-id">provisional</div>}</td>
              <td className="numeric">{a.wallLossPct === null ? "—" : `${fmt(a.wallLossPct, 1)}%`}</td>
              <td className="numeric">{fmt(a.corrosionRateMmYr, 2)}</td>
              <td className="numeric">{formatRemainingLife(a.remainingLifeYears)}</td>
              <td><FitPill fit={a.fit} /></td>
              <td className="row-actions no-print"><button className="mini-button" type="button" onClick={e => { e.stopPropagation(); onOpenAsset(a.assetId); }}>Asset detail <ArrowRight size={12} /></button></td>
            </tr>))}
          </tbody>
        </table>
        {!rows.length && <div className="empty-state">{emptyText}</div>}</div>
        <p className="demo-note">Showing {rows.length} of {all.length} assets. Data comes from Neon; SAP PM and Direct Viewer connectors are not configured.</p>
      </section>

      {selected && (
        <section className="panel detail-panel" aria-label="Assessment basis">
          <div className="panel-heading">
            <div><div className="panel-kicker">BASIS OF THE CONCLUSION</div><h2>{selected.assetName}</h2><p>{selected.assetId} · {selected.area} · {selected.department} · {selected.assetType}</p></div>
            <FitPill fit={selected.fit} />
          </div>
          <div className="rule-note inline">
            {selected.fit === "Fit for purpose" ? <CheckCircle2 size={15} /> : selected.fit === "Not fit for purpose" ? <XCircle size={15} /> : <Info size={15} />}
            <div><strong>Conclusion</strong><span>{selected.conclusion}</span></div>
          </div>
          <ul className="assumption-list basis">{selected.basis.map(line => <li key={line}>{line}</li>)}</ul>
          <div className="form-actions no-print"><button className="button button-outline" type="button" onClick={() => onOpenAsset(selected.assetId)}>Open asset detail <ArrowRight size={14} /></button></div>
        </section>
      )}
    </div>
  );
}
