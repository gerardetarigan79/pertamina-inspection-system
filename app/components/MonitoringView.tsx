"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { Activity, Check, ChevronDown, Database, Droplets, Info, Plus, Scale, Search, Trash2, X } from "lucide-react";
import { getAsset } from "../lib/assets";
import type { RegisteredAsset } from "../lib/types";
import { buildAssetConditions } from "../lib/condition";
import { APP_TODAY, formatDate } from "../lib/dates";
import {
  RATE_UNITS, WEIGHT_UNITS, buildRecord, emptyForm, lossRateMgPerDay, parseNumber, validate, weightLossMg,
  type FormErrors, type FormValues, type RateUnit, type WeightUnit,
} from "../lib/monitoring";
import { useInspectionSource } from "../lib/useSources";
import { useMonitoringStore } from "../lib/useMonitoringStore";
import LineChart from "./LineChart";
import Pager from "./Pager";

const PAGE_SIZE = 10;
const fmt = (n: number, d: number) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

const SERIES = [
  { key: "loss", label: "Coupon weight loss", unit: "mg/day", digits: 2 },
  { key: "rate", label: "Injection rate", unit: "L/day", digits: 1 },
  { key: "volume", label: "Injected volume", unit: "L", digits: 1 },
  { key: "potential", label: "Cathodic potential", unit: "mV", digits: 1 },
] as const;
type SeriesKey = (typeof SERIES)[number]["key"];

function Field({ label, error, hint, children, htmlFor, required }: { label: string; error?: string; hint?: string; children: ReactNode; htmlFor: string; required?: boolean }) {
  return (
    <div className={`field ${error ? "has-error" : ""}`}>
      <label htmlFor={htmlFor}>{label}{required && <b aria-hidden> *</b>}</label>
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export default function MonitoringView({ assets, department, notify, canWrite = false }: { assets: RegisteredAsset[]; department: string; notify: (m: string) => void; canWrite?: boolean }) {
  const { records, ready, error: monitoringError, add, remove } = useMonitoringStore();
  const insp = useInspectionSource(notify);
  const uid = useId().replace(/:/g, "");
  const id = (name: string) => `${uid}-${name}`;

  const [form, setForm] = useState<FormValues>(emptyForm());
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seriesKey, setSeriesKey] = useState<SeriesKey>("loss");
  const [assetPick, setAssetPick] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const errors: FormErrors = submitted ? validate(form, records, assets) : {};
  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setForm(f => ({ ...f, [key]: value }));

  // Live preview of what will be stored, in standard units.
  const preview = useMemo(() => {
    const f = WEIGHT_UNITS[form.weightUnit];
    const initial = parseNumber(form.initial) * f, retrieved = parseNumber(form.retrieved) * f, days = parseNumber(form.exposureDays);
    const rate = parseNumber(form.rateValue) * RATE_UNITS[form.rateUnit];
    const lossMg = (initial - retrieved) * 1000;
    return {
      lossMg: Number.isFinite(lossMg) ? lossMg : null,
      lossRate: Number.isFinite(lossMg) && days >= 1 ? lossMg / days : null,
      rateLpd: Number.isFinite(rate) ? rate : null,
    };
  }, [form]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setSubmitted(true);
    const found = validate(form, records, assets);
    if (Object.keys(found).length) {
      const first = (Object.keys(found) as (keyof FormValues)[])[0];
      document.getElementById(id(first))?.focus();
      return;
    }
    setSaving(true);
    try {
      await add(buildRecord(form));
      const hidden = department !== "All departments" && getAsset(assets, form.assetId)?.department !== department;
      notify(`${form.workflow} saved for ${form.assetId}.${hidden ? " It is hidden by the current department filter." : ""}`);
      setForm({ ...emptyForm(form.assetId), date: form.date, weightUnit: form.weightUnit, rateUnit: form.rateUnit, inhibitor: form.inhibitor, workflow: form.workflow });
      setSubmitted(false);
      setPage(1);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Unable to save monitoring record to Neon.");
    } finally {
      setSaving(false);
    }
  };

  const scoped = useMemo(() => records.filter(r => department === "All departments" || getAsset(assets, r.assetId)?.department === department), [records, department, assets]);
  const assetIds = useMemo(() => [...new Set(scoped.map(r => r.assetId))].sort(), [scoped]);
  const couponRecords = scoped.filter(r => r.workflow === "Corrosion Coupon Reading");
  // Until the user picks one, show the asset whose latest coupon loss rate is highest.
  const defaultAsset = useMemo(() => {
    const latest = new Map<string, (typeof couponRecords)[number]>();
    for (const r of couponRecords) { const p = latest.get(r.assetId); if (!p || r.date > p.date) latest.set(r.assetId, r); }
    let best = "", bestRate = -Infinity;
    for (const r of latest.values()) { const v = lossRateMgPerDay(r); if (v > bestRate) { bestRate = v; best = r.assetId; } }
    return best;
  }, [couponRecords]);
  const selected = assetIds.includes(assetPick) ? assetPick : defaultAsset || assetIds[0] || "";
  const selectedAsset = getAsset(assets, selected);
  const meta = SERIES.find(s => s.key === seriesKey)!;

  const assetRecords = useMemo(() => scoped.filter(r => r.assetId === selected && r.workflow === "Corrosion Coupon Reading").sort((a, b) => a.date.localeCompare(b.date)), [scoped, selected]);
  const injectionRecords = useMemo(() => scoped.filter(r => r.assetId === selected && r.workflow === "Corrosion Inhibitor Injection").sort((a, b) => a.date.localeCompare(b.date)), [scoped, selected]);
  const potentialRecords = useMemo(() => scoped.filter(r => r.assetId === selected && r.potentialMv !== null && r.potentialMv !== undefined).sort((a, b) => a.date.localeCompare(b.date)), [scoped, selected]);
  const points = useMemo(() => {
    if (seriesKey === "potential") return potentialRecords.map(r => ({ date: r.date, value: r.potentialMv! }));
    if (seriesKey === "rate") return injectionRecords
      .filter((r): r is typeof r & { injectionRateLpd: number } => r.injectionRateLpd !== null && Number.isFinite(r.injectionRateLpd))
      .map(r => ({ date: r.date, value: r.injectionRateLpd }));
    if (seriesKey === "volume") return injectionRecords
      .filter((r): r is typeof r & { injectedL: number } => r.injectedL !== null && Number.isFinite(r.injectedL))
      .map(r => ({ date: r.date, value: r.injectedL }));
    return assetRecords.map(r => ({ date: r.date, value: lossRateMgPerDay(r) }));
  }, [assetRecords, injectionRecords, potentialRecords, seriesKey]);
  const assetStats = useMemo(() => {
    const first = assetRecords[0], last = assetRecords[assetRecords.length - 1];
    const firstLoss = first ? lossRateMgPerDay(first) : null, lastLoss = last ? lossRateMgPerDay(last) : null;
    const validRates = injectionRecords.map(r => r.injectionRateLpd).filter((rate): rate is number => rate !== null && Number.isFinite(rate));
    const avgRate = validRates.length ? validRates.reduce((sum, rate) => sum + rate, 0) / validRates.length : null;
    return {
      lastLoss,
      change: firstLoss !== null && lastLoss !== null && firstLoss > 0 ? ((lastLoss - firstLoss) / firstLoss) * 100 : null,
      lastRate: injectionRecords.at(-1)?.injectionRateLpd ?? null,
      avgRate,
      since: first?.date ?? null,
      count: assetRecords.length,
    };
  }, [assetRecords, injectionRecords]);

  const inspection = useMemo(() => buildAssetConditions(insp.state.records, assets).find(a => a.asset.id === selected), [insp.state.records, selected, assets]);

  const summary = useMemo(() => {
    const latest = new Map<string, (typeof scoped)[number]>();
    for (const r of scoped) { const p = latest.get(r.assetId); if (!p || r.date > p.date) latest.set(r.assetId, r); }
    const items = [...latest.values()];
    const couponItems = items.filter(r => r.workflow === "Corrosion Coupon Reading");
    const top = couponItems.reduce<(typeof items)[number] | null>((m, r) => (!m || lossRateMgPerDay(r) > lossRateMgPerDay(m) ? r : m), null);
    const injectionItems = items.filter(r => r.workflow === "Corrosion Inhibitor Injection");
    const validRates = injectionItems.map(r => r.injectionRateLpd).filter((rate): rate is number => rate !== null && Number.isFinite(rate));
    const avgRate = validRates.length ? validRates.reduce((sum, rate) => sum + rate, 0) / validRates.length : null;
    return { top, avgRate };
  }, [scoped]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped
      .filter(r => !q || r.assetId.toLowerCase().includes(q) || (r.couponId ?? "").toLowerCase().includes(q) || r.workflow.toLowerCase().includes(q) || (getAsset(assets, r.assetId)?.name.toLowerCase().includes(q) ?? false))
      .sort((a, b) => b.date.localeCompare(a.date) || a.assetId.localeCompare(b.assetId));
  }, [scoped, query, assets]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = rows.slice((current - 1) * PAGE_SIZE, (current - 1) * PAGE_SIZE + PAGE_SIZE);

  return (
    <>
      {canWrite && <section className="panel form-panel">
        <div className="panel-heading">
          <div><div className="panel-kicker">NEW MITIGATION / MONITORING ENTRY</div><h2>Log a corrosion mitigation or monitoring reading</h2><p>Choose the workflow first; the form shows the measurements needed for that activity.</p></div>
          <span className="source-count">REQUIRED *</span>
        </div>
        <form onSubmit={submit} noValidate>
          <div className="form-grid">
            <Field label="Workflow" htmlFor={id("workflow")} required>
              <select id={id("workflow")} value={form.workflow} onChange={e => set("workflow", e.target.value as FormValues["workflow"])}>
                <option value="Corrosion Inhibitor Injection">Corrosion Inhibitor Injection</option>
                <option value="Corrosion Coupon Reading">Corrosion Coupon Reading</option>
                <option value="Water sampling">Water sampling</option>
                <option value="Cathodic Potential Reading">Cathodic Potential Reading</option>
                <option value="Close Interval Potential Reading">Close Interval Potential Reading</option>
                <option value="Transformer Rectifier Reading">Transformer Rectifier Reading</option>
              </select>
            </Field>
            <Field label="Asset" htmlFor={id("assetId")} error={errors.assetId} required>
              <select id={id("assetId")} value={form.assetId} onChange={e => set("assetId", e.target.value)} aria-invalid={!!errors.assetId} disabled={!assets.length}>
                <option value="">Select asset…</option>
                {assets.filter(a => form.workflow === "Close Interval Potential Reading" ? a.department === "Pipeline" : ["Cathodic Potential Reading", "Transformer Rectifier Reading"].includes(form.workflow) ? a.department === "Surface Facility" : true).map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
              </select>
            </Field>
            <Field label="Reading date" htmlFor={id("date")} error={errors.date} required>
              <input id={id("date")} type="date" max={APP_TODAY} value={form.date} onChange={e => set("date", e.target.value)} aria-invalid={!!errors.date} />
            </Field>
            {form.workflow === "Corrosion Coupon Reading" && <>
              <Field label="Coupon ID" htmlFor={id("couponId")} error={errors.couponId} required><input id={id("couponId")} value={form.couponId} onChange={e => set("couponId", e.target.value)} maxLength={30} /></Field>
              <Field label="Exposure (days)" htmlFor={id("exposureDays")} error={errors.exposureDays} required><input id={id("exposureDays")} type="number" min="1" max="365" value={form.exposureDays} onChange={e => set("exposureDays", e.target.value)} /></Field>
              <Field label="Initial coupon weight (g)" htmlFor={id("initial")} error={errors.initial} required><input id={id("initial")} type="number" min="0.0001" step="any" value={form.initial} onChange={e => set("initial", e.target.value)} /></Field>
              <Field label="Retrieved coupon weight (g)" htmlFor={id("retrieved")} error={errors.retrieved} required><input id={id("retrieved")} type="number" min="0" step="any" value={form.retrieved} onChange={e => set("retrieved", e.target.value)} /></Field>
            </>}
            {form.workflow === "Corrosion Inhibitor Injection" && <>
              <Field label="Inhibitor product" htmlFor={id("inhibitor")}><input id={id("inhibitor")} value={form.inhibitor} onChange={e => set("inhibitor", e.target.value)} maxLength={60} /></Field>
              <Field label="Injected volume (L)" htmlFor={id("injectedL")} error={errors.injectedL} required><input id={id("injectedL")} type="number" min="0" step="any" value={form.injectedL} onChange={e => set("injectedL", e.target.value)} /></Field>
              <Field label="Injection rate (L/day)" htmlFor={id("rateValue")} error={errors.rateValue} required><input id={id("rateValue")} type="number" min="0" step="any" value={form.rateValue} onChange={e => set("rateValue", e.target.value)} /></Field>
            </>}
            {form.workflow === "Water sampling" && <>
              <Field label="Sampling point" htmlFor={id("samplingPoint")} error={errors.samplingPoint} required><input id={id("samplingPoint")} value={form.samplingPoint} onChange={e => set("samplingPoint", e.target.value)} maxLength={100} /></Field>
              <Field label="pH" htmlFor={id("ph")} error={errors.ph}><input id={id("ph")} type="number" min="0" max="14" step="any" value={form.ph} onChange={e => set("ph", e.target.value)} /></Field>
              <Field label="Chloride (mg/L)" htmlFor={id("chloride")} error={errors.chloride}><input id={id("chloride")} type="number" min="0" step="any" value={form.chloride} onChange={e => set("chloride", e.target.value)} /></Field>
              <Field label="Dissolved iron (mg/L)" htmlFor={id("iron")} error={errors.iron}><input id={id("iron")} type="number" min="0" step="any" value={form.iron} onChange={e => set("iron", e.target.value)} /></Field>
            </>}
            {form.workflow === "Cathodic Potential Reading" && <>
              <Field label="Reading scope" htmlFor={id("scope")} error={errors.scope} required><select id={id("scope")} value={form.scope} onChange={e => set("scope", e.target.value)}><option>Process Plant</option><option>Structure</option></select></Field>
              <Field label="Reference electrode" htmlFor={id("referenceElectrode")} error={errors.referenceElectrode} required><input id={id("referenceElectrode")} value={form.referenceElectrode} onChange={e => set("referenceElectrode", e.target.value)} maxLength={60} /></Field>
              <Field label="Potential (mV)" htmlFor={id("potentialMv")} error={errors.potentialMv} required><input id={id("potentialMv")} type="number" step="any" value={form.potentialMv} onChange={e => set("potentialMv", e.target.value)} /></Field>
            </>}
            {form.workflow === "Close Interval Potential Reading" && <>
              <Field label="Pipeline chainage (m)" htmlFor={id("chainageM")} error={errors.chainageM} required><input id={id("chainageM")} type="number" min="0" step="any" value={form.chainageM} onChange={e => set("chainageM", e.target.value)} /></Field>
              <Field label="Potential (mV)" htmlFor={id("potentialMv")} error={errors.potentialMv} required><input id={id("potentialMv")} type="number" step="any" value={form.potentialMv} onChange={e => set("potentialMv", e.target.value)} /></Field>
              <Field label="Reference electrode" htmlFor={id("referenceElectrode")} error={errors.referenceElectrode} required><input id={id("referenceElectrode")} value={form.referenceElectrode} onChange={e => set("referenceElectrode", e.target.value)} maxLength={60} /></Field>
            </>}
            {form.workflow === "Transformer Rectifier Reading" && <>
              <Field label="Reading scope" htmlFor={id("scope")} error={errors.scope} required><select id={id("scope")} value={form.scope} onChange={e => set("scope", e.target.value)}><option>Process Plant</option></select></Field>
              <Field label="Output voltage (V)" htmlFor={id("outputVoltage")} error={errors.outputVoltage} required><input id={id("outputVoltage")} type="number" min="0" step="any" value={form.outputVoltage} onChange={e => set("outputVoltage", e.target.value)} /></Field>
              <Field label="Output current (A)" htmlFor={id("outputCurrent")} error={errors.outputCurrent} required><input id={id("outputCurrent")} type="number" min="0" step="any" value={form.outputCurrent} onChange={e => set("outputCurrent", e.target.value)} /></Field>
              <Field label="Reference electrode / test point" htmlFor={id("referenceElectrode")}><input id={id("referenceElectrode")} value={form.referenceElectrode} onChange={e => set("referenceElectrode", e.target.value)} maxLength={60} /></Field>
            </>}
            {form.workflow !== "Corrosion Coupon Reading" && form.workflow !== "Corrosion Inhibitor Injection" && <Field label="Notes" htmlFor={id("notes")}><input id={id("notes")} value={form.notes} onChange={e => set("notes", e.target.value)} maxLength={200} /></Field>}
            {form.workflow === "Corrosion Coupon Reading" && <div className="form-preview"><span>Calculated on save</span><div><p><b>{preview.lossMg === null ? "—" : fmt(preview.lossMg, 1) + " mg"}</b><small>Coupon weight loss</small></p><p><b>{preview.lossRate === null ? "—" : fmt(preview.lossRate, 2) + " mg/day"}</b><small>Coupon loss rate</small></p></div></div>}
          </div>
          {monitoringError && <div className="sync-error" role="alert"><Info size={14} /> {monitoringError}</div>}
          {!assets.length && <div className="sync-error" role="alert"><Info size={14} /> The Neon asset register is empty or unavailable.</div>}
          {submitted && Object.keys(errors).length > 0 && <div className="sync-error" role="alert"><Info size={14} /> Please fix {Object.keys(errors).length} field(s) before saving.</div>}
          <div className="form-actions">
            <button type="button" className="button button-quiet" onClick={() => { setForm(emptyForm()); setSubmitted(false); }}><X size={15} /> Clear</button>
            <button type="submit" className="button button-primary" disabled={saving || !assets.length || !ready || Boolean(monitoringError)}><Plus size={16} /> {saving ? "Saving…" : "Save record"}</button>
          </div>
        </form>
      </section>}
      <section className="panel">
        <div className="panel-heading"><div><div className="panel-kicker">WORKFLOW CATALOG</div><h2>Corrosion Mitigation and Monitoring</h2><p>Choose the operational reading type and follow the relevant asset scope.</p></div></div>
        <div className="param-tabs" role="list">
          {["Corrosion Inhibitor Injection", "Corrosion Coupon Reading", "Water sampling", "Cathodic Potential Reading · Process Plant / Structure", "Close Interval Potential Reading · Pipeline", "Transformer Rectifier Reading · Process Plant"].map(name => <span key={name} className="discipline-tag">{name}</span>)}
        </div>
        {!canWrite && <p className="page-subtitle">Read-only access: your role can view monitoring data but cannot create or delete readings.</p>}
      </section>

      <div className="metric-grid">
        <div className="metric-card"><div className="metric-top"><span>Monitoring records</span><span className="metric-icon blue"><Database size={18} /></span></div><div className="metric-value">{scoped.length}</div><div className="metric-change">{scoped.filter(r => r.source === "Form").length} added through the form</div></div>
        <div className="metric-card"><div className="metric-top"><span>Assets monitored</span><span className="metric-icon green"><Activity size={18} /></span></div><div className="metric-value">{assetIds.length}</div><div className="metric-change">linked by asset_id</div></div>
        <div className="metric-card"><div className="metric-top"><span>Highest coupon loss rate</span><span className="metric-icon amber"><Scale size={18} /></span></div><div className="metric-value">{summary.top ? fmt(lossRateMgPerDay(summary.top), 2) : "—"}<small className="metric-unit"> mg/day</small></div><div className="metric-change">{summary.top ? `${summary.top.assetId} · latest reading` : "no data"}</div></div>
        <div className="metric-card"><div className="metric-top"><span>Average injection rate</span><span className="metric-icon violet"><Droplets size={18} /></span></div><div className="metric-value">{summary.avgRate === null ? "—" : fmt(summary.avgRate, 1)}<small className="metric-unit"> L/day</small></div><div className="metric-change">latest reading per asset</div></div>
      </div>

      <section className="panel chart-panel">
        <div className="panel-heading">
          <div><div className="panel-kicker">MONITORING TREND</div><h2>{selectedAsset ? selectedAsset.name : "Corrosion monitoring"}</h2><p>{selectedAsset ? `${selectedAsset.id} · ${selectedAsset.area} · ${meta.label} (${meta.unit}) · all readings` : "No monitoring readings yet"}</p></div>
          <label className="select-wrap asset-select"><Database size={14} />
            <select value={selected} onChange={e => setAssetPick(e.target.value)} aria-label="Select asset" disabled={!assetIds.length}>
              {assetIds.map(a => <option key={a} value={a}>{a} — {getAsset(assets, a)?.name}</option>)}
            </select><ChevronDown size={13} />
          </label>
        </div>
        <div className="param-tabs" role="tablist">
          {SERIES.map(s => <button key={s.key} role="tab" aria-selected={s.key === seriesKey} className={s.key === seriesKey ? "active" : ""} onClick={() => setSeriesKey(s.key)}>{s.label}</button>)}
        </div>
        {assetStats ? (
          <>
            <div className="stat-strip">
              <div><span>Latest coupon loss rate</span><strong>{assetStats.lastLoss === null ? "—" : `${fmt(assetStats.lastLoss, 2)} mg/day`}</strong></div>
              <div><span>Change since first coupon reading ({assetStats.since ? formatDate(assetStats.since) : "—"})</span><strong className={assetStats.change !== null && assetStats.change > 0 ? "up-bad" : ""}>{assetStats.change === null ? "—" : `${assetStats.change > 0 ? "+" : ""}${fmt(assetStats.change, 0)}%`}</strong></div>
              <div><span>Latest injection rate</span><strong>{assetStats.lastRate === null ? "—" : `${fmt(assetStats.lastRate, 1)} L/day`}</strong></div>
              <div><span>Average injection rate</span><strong>{assetStats.avgRate === null ? "—" : `${fmt(assetStats.avgRate, 1)} L/day`}</strong></div>
            </div>
            <LineChart points={points} unit={meta.unit} digits={meta.digits} />
            <div className="rule-note inline">
              <Info size={15} />
              <div>
                <strong>Inspection context (SAP)</strong>
                <span>
                  {inspection && inspection.condition !== "No data"
                    ? <>Lowest thickness {fmt(inspection.minThicknessMm!, 2)} mm of {fmt(inspection.nominalMm!, 2)} mm nominal ({fmt(inspection.wallLossPct!, 1)}% wall loss, inspected {formatDate(inspection.latestDate!)})
                      {inspection.corrosionRate !== null && <> · thickness corrosion rate {fmt(inspection.corrosionRate, 2)} mm/yr between inspections</>}. Compare with the coupon trend above.</>
                    : insp.ready ? "No thickness inspection records for this asset are available in Neon, so there is nothing to compare against." : "Loading inspection records…"}
                </span>
              </div>
            </div>
          </>
        ) : <div className="empty-state">{ready ? "No monitoring readings for this department." : "Loading…"}</div>}
      </section>

      <section className="panel table-panel">
        <div className="panel-heading table-heading"><div><div className="panel-kicker">MONITORING LOG</div><h2>Mitigation and monitoring readings</h2><p>All readings, newest first. The period filter does not apply because readings are logged periodically.</p></div></div>
        <div className="table-toolbar">
          <div className="search-box"><Search size={15} /><input placeholder="Search asset, workflow or coupon ID..." value={query} onChange={e => { setQuery(e.target.value); setPage(1); }} />{query && <button onClick={() => { setQuery(""); setPage(1); }} aria-label="Clear search"><X size={14} /></button>}</div>
          <span className="result-count">{rows.length} records</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>DATE</th><th>ASSET / ASSET ID</th><th>WORKFLOW</th><th>COUPON</th><th className="num-h">INITIAL (G)</th><th className="num-h">RETRIEVED (G)</th><th className="num-h">EXPOSURE (D)</th><th className="num-h">LOSS (MG)</th><th className="num-h">LOSS RATE (MG/DAY)</th><th>INHIBITOR</th><th className="num-h">INJECTED (L)</th><th className="num-h">INJ. RATE (L/DAY)</th><th>SAMPLE POINT</th><th className="num-h">pH</th><th className="num-h">CHLORIDE (MG/L)</th><th className="num-h">IRON (MG/L)</th><th>SCOPE</th><th>REFERENCE</th><th className="num-h">POTENTIAL (MV)</th><th className="num-h">CHAINAGE (M)</th><th className="num-h">TR VOLTAGE (V)</th><th className="num-h">TR CURRENT (A)</th><th>SOURCE</th>{canWrite && <th>ACTIONS</th>}</tr></thead>
            <tbody>
              {visible.map(r => { const a = getAsset(assets, r.assetId); return (
                <tr key={r.id}>
                  <td className="date-cell">{formatDate(r.date)}</td>
                  <td><div className="asset-name">{a?.name}</div><div className="asset-id">{r.assetId}</div></td>
                  <td><span className="discipline-tag">{r.workflow}</span></td><td>{r.couponId || "—"}</td>
                  <td className="numeric">{r.couponInitialG === null ? "—" : fmt(r.couponInitialG, 3)}</td><td className="numeric">{r.couponFinalG === null ? "—" : fmt(r.couponFinalG, 3)}</td><td className="numeric">{r.exposureDays === null ? "—" : r.exposureDays}</td>
                  <td className="numeric">{r.workflow === "Corrosion Coupon Reading" ? fmt(weightLossMg(r), 1) : "—"}</td><td className="numeric strong-cell">{r.workflow === "Corrosion Coupon Reading" ? fmt(lossRateMgPerDay(r), 2) : "—"}</td>
                  <td>{r.inhibitor || "—"}</td><td className="numeric">{r.workflow === "Corrosion Inhibitor Injection" && r.injectedL !== null ? fmt(r.injectedL, 1) : "—"}</td><td className="numeric">{r.workflow === "Corrosion Inhibitor Injection" && r.injectionRateLpd !== null ? fmt(r.injectionRateLpd, 1) : "—"}</td>
                  <td>{r.samplingPoint || "—"}</td><td className="numeric">{r.ph === null || r.ph === undefined ? "—" : fmt(r.ph, 2)}</td>
                  <td className="numeric">{r.chlorideMgL == null ? "—" : fmt(r.chlorideMgL, 2)}</td><td className="numeric">{r.dissolvedIronMgL == null ? "—" : fmt(r.dissolvedIronMgL, 2)}</td>
                  <td>{r.scope || "—"}</td><td>{r.referenceElectrode || "—"}</td><td className="numeric">{r.potentialMv == null ? "—" : fmt(r.potentialMv, 1)}</td>
                  <td className="numeric">{r.chainageM == null ? "—" : fmt(r.chainageM, 1)}</td><td className="numeric">{r.outputVoltageV == null ? "—" : fmt(r.outputVoltageV, 2)}</td>
                  <td className="numeric">{r.outputCurrentA == null ? "—" : fmt(r.outputCurrentA, 2)}</td>
                  <td><span className={`discipline-tag ${r.source === "Form" ? "tag-new" : ""}`}>{r.source}</span></td>
                  {canWrite && <td className="row-actions">
                    {confirmId === r.id ? (
                      <>
                        <button className="mini-button danger" onClick={async () => { try { await remove(r.id); setConfirmId(null); notify(`Deleted the reading for ${r.assetId} on ${formatDate(r.date)}.`); } catch (error) { notify(error instanceof Error ? error.message : "Unable to delete monitoring record."); } }}><Check size={13} /> Delete</button>
                        <button className="mini-button" onClick={() => setConfirmId(null)}>Cancel</button>
                      </>
                    ) : <button className="row-more" onClick={() => setConfirmId(r.id)} aria-label={`Delete reading for ${r.assetId} on ${formatDate(r.date)}`}><Trash2 size={15} /></button>}
                  </td>}
                </tr>); })}
            </tbody>
          </table>
          {!visible.length && <div className="empty-state">{!ready ? "Loading…" : query ? "No readings match your search." : "No readings logged yet. Use the form above to add the first one."}</div>}
        </div>
        <div className="table-footer"><span>Showing <strong>{visible.length}</strong> of {rows.length} records <span className="demo-note">· Records are stored in the shared Neon database</span></span><Pager page={current} pageCount={pageCount} onChange={setPage} /></div>
      </section>
    </>
  );
}
