"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, Database, Info } from "lucide-react";
import { attachReviews, evaluateAlerts } from "../lib/alerts";
import { CONDITION_RULE, buildAssetConditions } from "../lib/condition";
import { formatDate } from "../lib/dates";
import { lossRateMgPerDay, weightLossMg } from "../lib/monitoring";
import { PARAMS, type ParamKey } from "../lib/params";
import type { RegisteredAsset } from "../lib/types";
import { useAlertReviews } from "../lib/useAlertReviews";
import { useAllInspections } from "../lib/useAllInspections";
import { useMonitoringStore } from "../lib/useMonitoringStore";
import { useProductionSource } from "../lib/useSources";
import { useWorkPrograms } from "../lib/useWorkPrograms";
import { LevelPill, ReviewPill, formatDateTime } from "./AlertPills";
import LineChart from "./LineChart";

const fmt = (n: number | null | undefined, d: number) =>
  n === null || n === undefined || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

const MONITORING_SERIES = [
  { key: "loss", label: "Coupon loss rate", unit: "mg/day", digits: 2 },
  { key: "rate", label: "Injection rate", unit: "L/day", digits: 1 },
] as const;
type MonitoringKey = (typeof MONITORING_SERIES)[number]["key"];

type Props = {
  assets: RegisteredAsset[];
  assetsLoading: boolean;
  assetsError: string;
  assetId: string;
  onSelectAsset: (assetId: string) => void;
  notify: (message: string) => void;
  onOpenAlerts: () => void;
  onOpenWorkPrograms: () => void;
};

export default function AssetDetailView({ assets, assetsLoading, assetsError, assetId, onSelectAsset, notify, onOpenAlerts, onOpenWorkPrograms }: Props) {
  const work = useWorkPrograms();
  const lookup = useMemo(() => assets.map(a => ({ id: a.id, nominalThickness: a.nominalThickness ?? null })), [assets]);
  const insp = useAllInspections(lookup);
  const prod = useProductionSource(notify);
  const monitoring = useMonitoringStore();
  const reviewStore = useAlertReviews();
  const [param, setParam] = useState<ParamKey>("pressure");
  const [monitoringKey, setMonitoringKey] = useState<MonitoringKey>("loss");

  const asset = assets.find(a => a.id === assetId) ?? assets[0];
  const loading = assetsLoading || !insp.ready || !prod.ready || !monitoring.ready;

  const condition = useMemo(() => asset ? buildAssetConditions(insp.records, [asset])[0] : undefined, [insp.records, asset]);
  const alert = useMemo(() => {
    if (!asset) return undefined;
    const ref = { id: asset.id, name: asset.name, area: asset.area, department: asset.department };
    return attachReviews(evaluateAlerts(insp.records, [ref], CONDITION_RULE), reviewStore.reviews)[0];
  }, [insp.records, asset, reviewStore.reviews]);

  const assetInspections = useMemo(() => asset ? insp.records.filter(r => r.assetId === asset.id) : [], [insp.records, asset]);
  const campaigns = useMemo(() => {
    const byDate = new Map<string, typeof assetInspections>();
    for (const r of assetInspections) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
    return [...byDate.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, rows]) => {
      const usable = rows.filter(r => Number.isFinite(r.measuredMm) && Number.isFinite(r.nominalMm) && r.nominalMm > 0);
      const worst = usable.length ? Math.max(...usable.map(r => ((r.nominalMm - r.measuredMm) / r.nominalMm) * 100)) : null;
      const lowest = usable.length ? Math.min(...usable.map(r => r.measuredMm)) : null;
      return { date, points: rows.length, lowest, worst };
    });
  }, [assetInspections]);

  const productionRecords = useMemo(() => asset ? prod.state.records.filter(r => r.assetId === asset.id).sort((a, b) => a.date.localeCompare(b.date)) : [], [prod.state.records, asset]);
  const meta = PARAMS.find(p => p.key === param)!;
  const productionSeries = useMemo(() => productionRecords.map(r => ({ date: r.date, value: r[param] })).filter(p => Number.isFinite(p.value)), [productionRecords, param]);
  const latestProduction = productionRecords[productionRecords.length - 1];

  const monitoringRecords = useMemo(() => asset ? monitoring.records.filter(r => r.assetId === asset.id).sort((a, b) => a.date.localeCompare(b.date)) : [], [monitoring.records, asset]);
  const monitoringMeta = MONITORING_SERIES.find(s => s.key === monitoringKey)!;
  const monitoringSeries = useMemo(
    () => monitoringRecords
      .map(r => ({ date: r.date, value: monitoringKey === "loss" ? lossRateMgPerDay(r) : r.injectionRateLpd }))
      .filter((p): p is { date: string; value: number } => p.value !== null && Number.isFinite(p.value)),
    [monitoringRecords, monitoringKey],
  );

  if (assetsLoading && !assets.length) return <section className="panel"><div className="empty-state">Loading asset register…</div></section>;
  if (assetsError) return <div className="sync-error" role="alert">{assetsError}</div>;
  if (!asset) return <section className="panel"><div className="empty-state">No registered assets are available yet.</div></section>;

  const assetPrograms = work.programs.filter(p => p.assetId === asset.id);
  const thicknessSeries = (condition?.history ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      {insp.error && <div className="sync-error" role="alert">Unable to load inspection records from Neon: {insp.error}</div>}
      {prod.error && <div className="sync-error" role="alert">Unable to load production data from Neon: {prod.error}</div>}
      {monitoring.error && <div className="sync-error" role="alert">Unable to load corrosion monitoring from Neon: {monitoring.error}</div>}

      <section className="panel">
        <div className="panel-heading">
          <div><div className="panel-kicker">ASSET DETAIL</div><h2>{asset.name}</h2><p>{asset.id} · {asset.area} · {asset.department}</p></div>
          <label className="select-wrap asset-select"><Database size={14} />
            <select value={asset.id} onChange={e => onSelectAsset(e.target.value)} aria-label="Select asset">
              {assets.map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </select><ChevronDown size={13} />
          </label>
        </div>
        <div className="stat-strip profile-strip">
          <div><span>Asset type</span><strong>{asset.type || "—"}</strong></div>
          <div><span>Material type</span><strong>{asset.materialType || "Not recorded"}</strong></div>
          <div><span>Nominal thickness</span><strong>{asset.nominalThickness != null ? `${fmt(asset.nominalThickness, 2)} mm` : "Not recorded"}</strong></div>
          <div><span>Condition</span><strong>{loading ? "…" : condition?.condition ?? "—"}</strong></div>
        </div>
        {!loading && condition && (
          <div className="rule-note inline"><Info size={15} /><div><strong>{condition.condition === "No data" ? "Not enough data to assess this asset" : "Basis of the condition status"}</strong><span>{condition.note}</span></div></div>
        )}
      </section>

      <section className="panel detail-panel">
        <div className="panel-heading">
          <div><div className="panel-kicker">RELATED ALERT</div><h2>{alert ? "Threshold alert for the latest inspection" : "No active alert"}</h2><p>Provisional wall-loss rule: Monitoring ≥ {CONDITION_RULE.monitoring}%, Attention ≥ {CONDITION_RULE.attention}%, Critical ≥ {CONDITION_RULE.critical}%</p></div>
          {alert && <div className="pill-row"><LevelPill level={alert.level} /><ReviewPill status={alert.status} /></div>}
        </div>
        {alert ? (
          <>
            <div className="rule-note inline"><AlertTriangle size={15} /><div><strong>Why this alert was raised</strong><span>{alert.reason}</span></div></div>
            <div className="review-meta">
              {alert.status === "Reviewed" && alert.reviewer ? <span>Reviewed by <strong>{alert.reviewer}</strong> on {formatDateTime(alert.reviewedAt)}: {alert.note}</span> : <span>This alert has not been reviewed yet.</span>}
            </div>
            <div className="form-actions"><button className="button button-outline" type="button" onClick={onOpenAlerts}>Go to alerts <ArrowRight size={14} /></button></div>
          </>
        ) : (
          <div className="rule-note inline"><CheckCircle2 size={15} /><div><span>{loading ? "Loading…" : condition?.condition === "No data" ? "This asset cannot be screened yet because there is not enough inspection data (see the basis above)." : "The latest inspection of this asset is below the Monitoring threshold, so no alert is raised."}</span></div></div>
        )}
      </section>

      <section className="panel detail-panel">
        <div className="panel-heading">
          <div><div className="panel-kicker">FOLLOW-UP</div><h2>Work programs</h2><p>{work.forbidden ? "Not available for your role" : `${assetPrograms.length} work program${assetPrograms.length === 1 ? "" : "s"} linked to this asset`}</p></div>
          {!work.forbidden && <button className="button button-outline" type="button" onClick={onOpenWorkPrograms}>Open work programs <ArrowRight size={14} /></button>}
        </div>
        {work.forbidden ? <div className="rule-note inline"><Info size={15} /><div><span>Your role cannot read work programs, so follow-up actions are not shown here.</span></div></div>
          : work.error ? <div className="sync-error" role="alert">{work.error}</div>
          : assetPrograms.length ? (
            <div className="table-scroll tml-table"><table>
              <thead><tr><th>STATUS</th><th>DUE</th><th>PIC</th><th>FINDING</th><th>WORK TO BE DONE</th></tr></thead>
              <tbody>{assetPrograms.map(p => <tr key={p.id}><td>{p.status}</td><td className="date-cell">{formatDate(p.dueDate)}</td><td>{p.pic}</td><td className="wrap-cell">{p.findingDescription}</td><td className="wrap-cell">{p.workDescription}</td></tr>)}</tbody>
            </table></div>
          ) : <div className="empty-state">{work.ready ? "No work program has been created for this asset yet." : "Loading work programs…"}</div>}
      </section>

      <section className="panel detail-panel">
        <div className="panel-heading"><div><div className="panel-kicker">INSPECTION</div><h2>Wall thickness history</h2><p>{campaigns.length} inspection{campaigns.length === 1 ? "" : "s"} · {assetInspections.length} measurement{assetInspections.length === 1 ? "" : "s"}</p></div></div>
        <div className="detail-grid">
          <div className="sub-panel"><h3>Lowest thickness per inspection</h3><p>mm, across all measurement points of each inspection</p><LineChart points={thicknessSeries} unit="mm" digits={2} /></div>
          <div className="sub-panel table-scroll"><h3>Inspections</h3><p>Newest first</p>
            <table><thead><tr><th>DATE</th><th className="num-h">POINTS</th><th className="num-h">LOWEST (MM)</th><th className="num-h">WORST WALL LOSS</th></tr></thead>
              <tbody>{campaigns.map(c => <tr key={c.date}><td className="date-cell">{formatDate(c.date)}</td><td className="numeric">{c.points}</td><td className="numeric strong-cell">{fmt(c.lowest, 2)}</td><td className="numeric">{c.worst === null ? "—" : `${fmt(c.worst, 1)}%`}</td></tr>)}</tbody></table>
            {!campaigns.length && <div className="empty-state">{loading ? "Loading…" : "No inspection records for this asset."}</div>}
          </div>
        </div>
        {condition && condition.readings.length > 0 && (
          <div className="table-scroll tml-table"><table>
            <thead><tr><th>MEASUREMENT POINT (LATEST INSPECTION)</th><th className="num-h">NOMINAL (MM)</th><th className="num-h">MEASURED (MM)</th><th className="num-h">WALL LOSS</th><th>CORROSION TYPE</th></tr></thead>
            <tbody>{condition.readings.map(r => <tr key={r.tml}><td>{r.tml}</td><td className="numeric">{fmt(r.nominalMm, 2)}</td><td className="numeric strong-cell">{fmt(r.measuredMm, 2)}</td><td className="numeric">{fmt(r.lossPct, 1)}%</td><td><span className="discipline-tag">{r.corrosionType}</span></td></tr>)}</tbody>
          </table></div>
        )}
      </section>

      <section className="panel detail-panel">
        <div className="panel-heading"><div><div className="panel-kicker">PRODUCTION</div><h2>Operating parameters</h2><p>{latestProduction ? `Latest reading ${formatDate(latestProduction.date)}: ${fmt(latestProduction[param], meta.digits)} ${meta.unit}` : "No production data for this asset"}</p></div></div>
        <div className="param-tabs" role="tablist">
          {PARAMS.map(p => <button key={p.key} role="tab" aria-selected={p.key === param} className={p.key === param ? "active" : ""} onClick={() => setParam(p.key)}>{p.label}</button>)}
        </div>
        <LineChart points={productionSeries} unit={meta.unit} digits={meta.digits} />
        {!productionRecords.length && !loading && <div className="empty-state">No production readings are stored for this asset.</div>}
      </section>

      <section className="panel detail-panel">
        <div className="panel-heading"><div><div className="panel-kicker">CORROSION MONITORING</div><h2>Coupons and inhibitor injection</h2><p>{monitoringRecords.length} reading{monitoringRecords.length === 1 ? "" : "s"} stored for this asset</p></div></div>
        <div className="param-tabs" role="tablist">
          {MONITORING_SERIES.map(s => <button key={s.key} role="tab" aria-selected={s.key === monitoringKey} className={s.key === monitoringKey ? "active" : ""} onClick={() => setMonitoringKey(s.key)}>{s.label}</button>)}
        </div>
        <LineChart points={monitoringSeries} unit={monitoringMeta.unit} digits={monitoringMeta.digits} />
        {monitoringRecords.length > 0 ? (
          <div className="table-scroll tml-table"><table>
            <thead><tr><th>DATE</th><th>COUPON</th><th className="num-h">LOSS (MG)</th><th className="num-h">LOSS RATE (MG/DAY)</th><th>INHIBITOR</th><th className="num-h">INJ. RATE (L/DAY)</th></tr></thead>
            <tbody>{monitoringRecords.slice(-8).reverse().map(r => <tr key={r.id}><td className="date-cell">{formatDate(r.date)}</td><td>{r.couponId}</td><td className="numeric">{fmt(weightLossMg(r), 1)}</td><td className="numeric strong-cell">{fmt(lossRateMgPerDay(r), 2)}</td><td>{r.inhibitor || "—"}</td><td className="numeric">{fmt(r.injectionRateLpd, 1)}</td></tr>)}</tbody>
          </table></div>
        ) : !loading && <div className="empty-state">No corrosion monitoring readings are stored for this asset.</div>}
      </section>
    </>
  );
}
