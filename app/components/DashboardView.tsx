"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, Database, Info, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { attachReviews, countByStatus, evaluateAlerts } from "../lib/alerts";
import { PROVISIONAL_RULE, assessAssets, summarizeAssessments, type FitStatus } from "../lib/assessment";
import { CONDITION_RULE } from "../lib/condition";
import { APP_TODAY } from "../lib/dates";
import type { RegisteredAsset } from "../lib/types";
import { useAlertReviews } from "../lib/useAlertReviews";
import { useAllInspections } from "../lib/useAllInspections";
import BarChart from "./BarChart";

type Props = {
  assets: RegisteredAsset[];
  assetsLoading: boolean;
  assetsError: string;
  department: string;
  onOpenAssessment: (filter?: FitStatus) => void;
  onOpenPage: (page: string) => void;
};

function Kpi({ label, value, hint, icon, tone, onOpen }: { label: string; value: number | string; hint: string; icon: React.ReactNode; tone: string; onOpen?: () => void }) {
  const body = (
    <>
      <div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div>
      <div className="metric-value">{value}</div>
      <div className="metric-change">{hint}{onOpen && <ArrowRight size={11} />}</div>
    </>
  );
  return onOpen
    ? <button type="button" className="metric-card kpi-card kpi-link" onClick={onOpen} aria-label={`${label}: ${value}. Open in Assessment`}>{body}</button>
    : <div className="metric-card kpi-card">{body}</div>;
}

export default function DashboardView({ assets, assetsLoading, assetsError, department, onOpenAssessment, onOpenPage }: Props) {
  const lookup = useMemo(() => assets.map(a => ({ id: a.id, nominalThickness: a.nominalThickness ?? null })), [assets]);
  const insp = useAllInspections(lookup);
  const reviewStore = useAlertReviews();
  const [refreshing, setRefreshing] = useState(false);

  const scoped = useMemo(() => assets.filter(a => department === "All departments" || a.department === department), [assets, department]);
  const refs = useMemo(() => scoped.map(a => ({ id: a.id, name: a.name, area: a.area, department: a.department, type: a.type })), [scoped]);
  // The Assessment page uses the same function, so both always show the same numbers.
  const assessments = useMemo(() => assessAssets(insp.records, refs, { asOf: APP_TODAY }), [insp.records, refs]);
  const summary = useMemo(() => summarizeAssessments(assessments), [assessments]);
  const alertTotals = useMemo(
    () => countByStatus(attachReviews(evaluateAlerts(insp.records, refs, CONDITION_RULE), reviewStore.reviews)),
    [insp.records, refs, reviewStore.reviews],
  );

  const year = APP_TODAY.slice(0, 4);
  const loading = assetsLoading || !insp.ready;
  const dash = (n: number) => (loading ? "…" : n);
  const refresh = async () => { setRefreshing(true); try { await Promise.all([insp.reload(), reviewStore.reload()]); } finally { setRefreshing(false); } };

  const pipelines = summary.byDepartment.find(d => d.label === "Pipeline")?.count ?? 0;
  const facilities = summary.byDepartment.find(d => d.label === "Surface Facility")?.count ?? 0;
  const assetBars = summary.byAssetType.map(t => ({ label: t.label, value: t.count, tone: "blue" as const, hint: `${t.label}: ${t.count} assets` }));
  const lifeBars = [
    { label: "Fit up to 5 years ahead", value: summary.life.fit5, tone: "green" as const, hint: "Estimated remaining life of 5 years or more (includes the 10-year group)" },
    { label: "Fit up to 10 years ahead", value: summary.life.fit10, tone: "green" as const, hint: "Estimated remaining life of 10 years or more" },
    { label: "Needs repair in 1–3 years", value: summary.life.repair1to3, tone: "amber" as const, hint: "Estimated remaining life from 1 to under 3 years" },
    { label: "Needs repair in 3–5 years", value: summary.life.repair3to5, tone: "amber" as const, hint: "Estimated remaining life from 3 to under 5 years" },
    { label: "Needs action within 1 year", value: summary.life.under1, tone: "red" as const, hint: "Under 1 year left, or already not fit for purpose" },
    { label: "Not estimable yet", value: summary.life.unknown, tone: "slate" as const, hint: "Needs at least two inspections of the same measurement point" },
  ];

  return (
    <>
      {assetsError && <div className="sync-error" role="alert">{assetsError}</div>}
      {insp.error && <div className="sync-error" role="alert">Unable to load inspection records from Neon: {insp.error}</div>}
      {insp.pipelineError && <div className="rule-note inline"><AlertTriangle size={15} /><div><strong>Imported pipeline inspections unavailable</strong><span>{insp.pipelineError} The figures below use the other inspection records only.</span></div></div>}

      <div className="rule-note">
        <Info size={15} />
        <div>
          <strong>Management view. Calculation rules are provisional and need partner approval</strong>
          <span>
            Every number here comes from the Assessment page. “Inspected” means at least one inspection dated in {year}. Fit for purpose means the lowest measured thickness is above the minimum allowable thickness, taken as {Math.round(PROVISIONAL_RULE.minAllowableFraction * 100)}% of nominal until the asset register holds the real value.
            Remaining life = (lowest thickness − minimum allowable) ÷ worst measured corrosion rate. Treat these as screening results, not a fitness-for-service decision.
          </span>
        </div>
      </div>

      <div className="kpi-grid">
        <Kpi label="Total assets" value={dash(summary.total)} hint={`${pipelines} pipeline · ${facilities} surface facility`} icon={<Database size={18} />} tone="blue" />
        <Kpi label={`Inspected in ${year}`} value={dash(summary.inspectedThisYear)} hint="at least one inspection this year" icon={<ShieldCheck size={18} />} tone="green" />
        <Kpi label={`Not inspected in ${year}`} value={dash(summary.notInspectedThisYear)} hint="no inspection dated this year" icon={<AlertTriangle size={18} />} tone="amber" />
        <Kpi label="Fit for purpose" value={dash(summary.fit)} hint="open in Assessment" icon={<CheckCircle2 size={18} />} tone="green" onOpen={() => onOpenAssessment("Fit for purpose")} />
        <Kpi label="Not fit for purpose" value={dash(summary.notFit)} hint="open in Assessment" icon={<XCircle size={18} />} tone="red" onOpen={() => onOpenAssessment("Not fit for purpose")} />
        <Kpi label="Not assessed" value={dash(summary.notAssessed)} hint="not enough inspection data" icon={<Info size={18} />} tone="violet" onOpen={() => onOpenAssessment("Not assessed")} />
      </div>

      <div className="kpi-charts">
        <section className="panel">
          <div className="panel-heading"><div><div className="panel-kicker">TOTAL ASSETS</div><h2>Assets by type</h2><p>{loading ? "Loading…" : `${summary.total} assets in this view`}</p></div></div>
          {loading ? <div className="empty-state">Loading assets…</div> : <BarChart bars={assetBars} ariaLabel="Total assets by type" emptyText="No assets are registered for this facility type." />}
        </section>
        <section className="panel">
          <div className="panel-heading"><div><div className="panel-kicker">REMAINING LIFE</div><h2>Expected remaining life</h2><p>Number of assets in each band. The first two bars are cumulative.</p></div></div>
          {loading ? <div className="empty-state">Loading assessment…</div> : <BarChart bars={lifeBars} ariaLabel="Assets by remaining life" />}
          <div className="demo-note kpi-foot">An asset that stays fit for 10 years is also counted in “fit up to 5 years”. Assets with only one inspection cannot be estimated and are shown separately.</div>
        </section>
      </div>

      <section className="panel kpi-actions">
        <div className="panel-heading">
          <div><div className="panel-kicker">NEXT STEPS</div><h2>From the numbers to the work</h2><p>The engineer pages hold the detail behind these figures.</p></div>
          <div className="pill-row">
            <button className="button button-outline" type="button" onClick={() => void refresh()} disabled={refreshing || loading}><RefreshCw size={14} className={refreshing ? "spin" : ""} /> {refreshing ? "Refreshing…" : "Refresh data"}</button>
            <button className="button button-outline" type="button" onClick={() => onOpenPage("Alerts")}><AlertTriangle size={14} /> Alerts ({loading || reviewStore.error ? "…" : alertTotals.open} open)</button>
            <button className="button button-outline" type="button" onClick={() => onOpenPage("Asset evaluation")}>Asset evaluation</button>
            <button className="button button-primary" type="button" onClick={() => onOpenAssessment()}><ClipboardCheck size={15} /> Open Assessment</button>
          </div>
        </div>
        <div className="demo-note">
          {insp.loadedAt ? `Last refreshed ${insp.loadedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. ` : ""}
          Data comes from Neon ({insp.records.length} inspection measurements). SAP PM and Direct Viewer connectors are not configured.
          {insp.skippedNoNominal > 0 ? ` ${insp.skippedNoNominal} imported pipeline reading${insp.skippedNoNominal === 1 ? " was" : "s were"} skipped because the asset register has no nominal thickness.` : ""}
        </div>
      </section>
    </>
  );
}
