"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, RotateCcw, X } from "lucide-react";
import { ALERT_LEVELS, attachReviews, countByStatus, evaluateAlerts, filterAlerts, type AlertLevel, type AlertWithReview, type ReviewStatus } from "../lib/alerts";
import { MAX_REVIEW_NOTE, MIN_REVIEW_NOTE } from "../lib/alert-review-validation";
import { CONDITION_RULE } from "../lib/condition";
import { formatDate } from "../lib/dates";
import type { RegisteredAsset } from "../lib/types";
import { useAlertReviews } from "../lib/useAlertReviews";
import { useAllInspections } from "../lib/useAllInspections";
import { summarizePrograms } from "../lib/report-csv";
import { useWorkPrograms } from "../lib/useWorkPrograms";
import { LevelPill, ReviewPill, formatDateTime } from "./AlertPills";

type Props = {
  assets: RegisteredAsset[];
  assetsLoading: boolean;
  assetsError: string;
  department: string;
  canReview: boolean;
  notify: (message: string) => void;
  onOpenAsset: (assetId: string) => void;
  onOpenWorkPrograms: () => void;
};

export default function AlertsView({ assets, assetsLoading, assetsError, department, canReview, notify, onOpenAsset, onOpenWorkPrograms }: Props) {
  const lookup = useMemo(() => assets.map(a => ({ id: a.id, nominalThickness: a.nominalThickness ?? null })), [assets]);
  const insp = useAllInspections(lookup);
  const reviewStore = useAlertReviews();
  const work = useWorkPrograms();

  const [assetId, setAssetId] = useState("");
  const [level, setLevel] = useState<AlertLevel | "">("");
  const [status, setStatus] = useState<ReviewStatus | "">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedKey, setSelectedKey] = useState("");

  const scopedAssets = useMemo(
    () => assets.filter(a => department === "All departments" || a.department === department),
    [assets, department],
  );
  const loading = assetsLoading || !insp.ready || !reviewStore.ready;
  const rangeInvalid = Boolean(from && to && from > to);

  const evaluated = useMemo(
    () => attachReviews(evaluateAlerts(insp.records, scopedAssets, CONDITION_RULE, { from: from || undefined, to: to || undefined }), reviewStore.reviews),
    [insp.records, scopedAssets, from, to, reviewStore.reviews],
  );
  const alerts = useMemo(() => filterAlerts(evaluated, { assetId, level, status }), [evaluated, assetId, level, status]);
  const totals = useMemo(() => countByStatus(evaluated), [evaluated]);
  const selected = alerts.find(a => a.key === selectedKey) ?? alerts[0];
  const filtersActive = Boolean(assetId || level || status || from || to);
  const clear = () => { setAssetId(""); setLevel(""); setStatus(""); setFrom(""); setTo(""); };

  const emptyMessage = loading ? "Loading alerts…"
    : rangeInvalid ? "The start date must be on or before the end date."
    : !insp.records.length ? "No inspection records are available, so no alerts can be evaluated yet."
    : evaluated.length === 0 ? "No asset currently meets a screening threshold for the selected facility type and date range."
    : "No alerts match the selected filters.";

  return (
    <>
      {assetsError && <div className="sync-error" role="alert">{assetsError}</div>}
      {insp.error && <div className="sync-error" role="alert">Unable to load inspection records from Neon: {insp.error}</div>}
      {insp.pipelineError && <div className="rule-note inline"><AlertTriangle size={15} /><div><strong>Imported pipeline inspections unavailable</strong><span>{insp.pipelineError} Alerts are evaluated from the other inspection records only.</span></div></div>}
      {reviewStore.error && <div className="rule-note inline"><AlertTriangle size={15} /><div><strong>Review history unavailable</strong><span>{reviewStore.error} Alerts are still listed as Open and reviews cannot be saved until this is resolved.</span></div></div>}
      {insp.skippedNoNominal > 0 && <div className="rule-note inline"><Info size={15} /><div><strong>{insp.skippedNoNominal} imported pipeline reading{insp.skippedNoNominal === 1 ? "" : "s"} not evaluated</strong><span>The asset register has no nominal thickness for these assets, so wall loss cannot be calculated. Nothing was guessed.</span></div></div>}

      <div className="rule-note">
        <Info size={15} />
        <div>
          <strong>How alerts are created (provisional rule; requires engineering approval)</strong>
          <span>
            Each asset is evaluated on its latest inspection in the selected date range. The worst wall loss across its measurement points sets the level:
            Monitoring ≥ {CONDITION_RULE.monitoring}%, Attention ≥ {CONDITION_RULE.attention}%, Critical ≥ {CONDITION_RULE.critical}%.
            There is one alert per asset and inspection date, so re-evaluating never creates duplicates. These thresholds are not a verified minimum allowable thickness; confirm them with the corrosion engineer and the partner before operational use.
          </span>
        </div>
      </div>

      <div className="metric-grid">
        <div className="metric-card"><div className="metric-top"><span>Open alerts</span><span className="metric-icon amber"><AlertTriangle size={18} /></span></div><div className="metric-value">{loading ? "…" : totals.open}</div><div className="metric-change">awaiting review</div></div>
        <div className="metric-card"><div className="metric-top"><span>Open Critical</span><span className="metric-icon violet"><AlertTriangle size={18} /></span></div><div className="metric-value">{loading ? "…" : totals.openCritical}</div><div className="metric-change">highest priority</div></div>
        <div className="metric-card"><div className="metric-top"><span>Reviewed</span><span className="metric-icon green"><CheckCircle2 size={18} /></span></div><div className="metric-value">{loading ? "…" : totals.reviewed}</div><div className="metric-change">with a saved note</div></div>
        <div className="metric-card"><div className="metric-top"><span>Assets evaluated</span><span className="metric-icon blue"><Info size={18} /></span></div><div className="metric-value">{loading ? "…" : scopedAssets.length}</div><div className="metric-change">in this facility type</div></div>
      </div>

      <section className="panel table-panel">
        <div className="panel-heading table-heading">
          <div><div className="panel-kicker">ALERTS</div><h2>Assets requiring review</h2><p>Most severe first. Select an alert to read the reason and record a review.</p></div>
          {filtersActive && <button className="button button-quiet" onClick={clear}><X size={14} /> Clear filters</button>}
        </div>
        <div className="dashboard-filter-grid alerts-filters">
          <label className="field"><span>Asset</span>
            <select value={assetId} onChange={e => setAssetId(e.target.value)}>
              <option value="">All assets</option>
              {scopedAssets.map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Level</span>
            <select value={level} onChange={e => setLevel(e.target.value as AlertLevel | "")}>
              <option value="">All levels</option>
              {ALERT_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="field"><span>Status</span>
            <select value={status} onChange={e => setStatus(e.target.value as ReviewStatus | "")}>
              <option value="">All statuses</option>
              <option value="Open">Open</option>
              <option value="Reviewed">Reviewed</option>
            </select>
          </label>
          <label className="field"><span>From date</span><input aria-label="Alerts from date" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
          <label className="field"><span>To date</span><input aria-label="Alerts to date" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
        </div>
        <div className="demo-note" style={{ padding: "0 18px 10px" }}>The “Last N days” selector in the header does not apply to alerts; use the date range above to limit which inspections are evaluated.</div>
        {rangeInvalid && <div className="sync-error" role="alert">The start date must be on or before the end date.</div>}
        <div className="table-scroll">
          <table>
            <thead><tr><th>ASSET / ASSET ID</th><th>LEVEL</th><th>FINDING</th><th>INSPECTION</th><th>STATUS</th><th>REVIEWED BY</th><th /></tr></thead>
            <tbody>
              {alerts.map(a => (
                <tr key={a.key} className={`clickable ${selected?.key === a.key ? "row-selected" : ""}`} tabIndex={0} aria-selected={selected?.key === a.key}
                  onClick={() => setSelectedKey(a.key)} onKeyDown={e => { if (e.key === "Enter") setSelectedKey(a.key); }}>
                  <td><div className="asset-name">{a.assetName}</div><div className="asset-id">{a.assetId}</div></td>
                  <td><LevelPill level={a.level} /></td>
                  <td className="numeric">{a.wallLossPct.toFixed(1)}% wall loss at {a.worstTml}</td>
                  <td className="date-cell">{formatDate(a.inspectionDate)}</td>
                  <td><ReviewPill status={a.status} /></td>
                  <td className="date-cell">{a.reviewer ? `${a.reviewer} · ${formatDateTime(a.reviewedAt)}` : "—"}</td>
                  <td className="row-actions"><button className="mini-button" onClick={e => { e.stopPropagation(); onOpenAsset(a.assetId); }}>Asset detail <ArrowRight size={12} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!alerts.length && <div className="empty-state">{emptyMessage}</div>}
        </div>
        <div className="table-footer"><span>Showing <strong>{alerts.length}</strong> of {evaluated.length} alerts <span className="demo-note">· Calculated from records stored in Neon{insp.loadedAt ? `, loaded ${insp.loadedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}</span></span></div>
      </section>

      {selected && (
        <ReviewPanel
          key={selected.key}
          alert={selected}
          canReview={canReview && !reviewStore.error}
          onSave={async (nextStatus, note) => {
            await reviewStore.save({ alertKey: selected.key, assetId: selected.assetId, inspectionDate: selected.inspectionDate, level: selected.level, status: nextStatus, note });
            notify(nextStatus === "Reviewed" ? `Alert for ${selected.assetId} marked as reviewed.` : `Alert for ${selected.assetId} reopened.`);
          }}
          onOpenAsset={() => onOpenAsset(selected.assetId)}
          followUp={work.forbidden ? null : {
            text: work.error ? `Work programs could not be loaded: ${work.error}`
              : !work.ready ? "Loading work programs…"
              : (() => { const linked = work.programs.filter(p => p.assetId === selected.assetId); return linked.length ? `This asset has ${summarizePrograms(linked)}.` : "No work program has been created for this asset yet."; })(),
            onOpen: onOpenWorkPrograms,
          }}
        />
      )}
    </>
  );
}

function ReviewPanel({ alert, canReview, onSave, onOpenAsset, followUp }: {
  alert: AlertWithReview; canReview: boolean; onSave: (status: ReviewStatus, note: string) => Promise<void>; onOpenAsset: () => void;
  followUp: { text: string; onOpen: () => void } | null;
}) {
  const [note, setNote] = useState(alert.note);
  const [saving, setSaving] = useState<ReviewStatus | null>(null);
  const [error, setError] = useState("");
  const trimmed = note.trim();
  const tooShort = trimmed.length < MIN_REVIEW_NOTE;

  const submit = async (next: ReviewStatus) => {
    if (next === "Reviewed" && tooShort) { setError(`Add a review note of at least ${MIN_REVIEW_NOTE} characters before marking this alert as reviewed.`); return; }
    setSaving(next);
    setError("");
    try { await onSave(next, trimmed); } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save the review."); } finally { setSaving(null); }
  };

  return (
    <section className="panel detail-panel" aria-label="Alert review">
      <div className="panel-heading">
        <div><div className="panel-kicker">ALERT REVIEW</div><h2>{alert.assetName}</h2><p>{alert.assetId} · {alert.area} · {alert.department} · inspected {formatDate(alert.inspectionDate)}</p></div>
        <div className="pill-row"><LevelPill level={alert.level} /><ReviewPill status={alert.status} /></div>
      </div>
      <div className="stat-strip">
        <div><span>Worst wall loss</span><strong>{alert.wallLossPct.toFixed(1)}%</strong></div>
        <div><span>Measured / nominal</span><strong>{alert.measuredMm.toFixed(2)} / {alert.nominalMm.toFixed(2)} mm</strong></div>
        <div><span>Worst location</span><strong>{alert.worstTml}</strong></div>
        <div><span>Previous inspection</span><strong>{alert.previousWallLossPct === null ? "None" : `${alert.previousWallLossPct.toFixed(1)}%`}</strong></div>
      </div>
      <div className="rule-note inline"><Info size={15} /><div><strong>Why this alert was raised</strong><span>{alert.reason}</span></div></div>
      {followUp && <div className="rule-note inline"><CheckCircle2 size={15} /><div><strong>Follow-up</strong><span>{followUp.text}</span></div><button className="mini-button" type="button" onClick={followUp.onOpen}>Open work programs <ArrowRight size={12} /></button></div>}

      <div className="review-form">
        <label className="field" htmlFor="alert-review-note"><span>Review note{alert.status === "Reviewed" ? "" : " (required to mark as reviewed)"}</span></label>
        <textarea id="alert-review-note" value={note} onChange={e => setNote(e.target.value)} maxLength={MAX_REVIEW_NOTE} rows={4} disabled={!canReview || saving !== null}
          placeholder={canReview ? "What was checked and what was decided?" : "You do not have permission to review alerts."} aria-invalid={Boolean(error)} />
        <div className="review-meta">
          <span>{trimmed.length}/{MAX_REVIEW_NOTE}</span>
          {alert.reviewer && <span>Last updated by <strong>{alert.reviewer}</strong> on {formatDateTime(alert.reviewedAt)}</span>}
        </div>
        {error && <div className="sync-error" role="alert"><AlertTriangle size={14} /> {error}</div>}
        <div className="form-actions">
          <button className="button button-outline" type="button" onClick={onOpenAsset}>Open asset detail <ArrowRight size={14} /></button>
          {canReview && alert.status === "Reviewed" && <button className="button button-quiet" type="button" disabled={saving !== null} onClick={() => void submit("Open")}><RotateCcw size={14} /> {saving === "Open" ? "Reopening…" : "Reopen"}</button>}
          {canReview && <button className="button button-primary" type="button" disabled={saving !== null} onClick={() => void submit("Reviewed")}><CheckCircle2 size={15} /> {saving === "Reviewed" ? "Saving…" : alert.status === "Reviewed" ? "Update review" : "Mark as reviewed"}</button>}
        </div>
      </div>
    </section>
  );
}
