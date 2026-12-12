"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { canAccessPage, canPerformAction, hasPermission } from "./lib/permissions";
import NotificationsBell from "./components/NotificationsBell";
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarDays, CheckCircle2, ChevronDown, ChevronRight,
  CircleHelp, Command, Database, FileSpreadsheet, Filter, Gauge, Layers3,
  ClipboardCheck, LayoutDashboard, Menu, LogOut, Search, Settings2, ShieldCheck,
  Waves, Wrench, X,
} from "lucide-react";
import ProductionView from "./components/ProductionView";
import InspectionView from "./components/InspectionView";
import AssetConditionView from "./components/AssetConditionView";
import DataImportWorkspace from "./components/DataImportWorkspace";
import MonitoringView from "./components/MonitoringView";
import UnifiedInsightsView from "./components/UnifiedInsightsView";
import DashboardView from "./components/DashboardView";
import AssessmentView from "./components/AssessmentView";
import type { FitStatus } from "./lib/assessment";
import AssetManagement from "./components/AssetManagement";
import WorkProgramsView from "./components/WorkProgramsView";
import AlertsView from "./components/AlertsView";
import AssetDetailView from "./components/AssetDetailView";
import ReportsView from "./components/ReportsView";
import { normalizeAsset } from "./lib/normalize";
import type { RegisteredAsset } from "./lib/types";

type Asset = {
  asset_id: string;
  asset_name: string;
  asset_type: string;
  material_type?: string | null;
  area: string;
  department: "Pipeline" | "Surface Facility";
  nominal_thickness: number | null;
  latest_thickness: number | null;
  operating_pressure: number | null;
  condition: string | null;
  last_inspection_date: string | null;
  is_sample: boolean;
};


const navGroups = [
  { label: "WORKSPACE", items: [{ name: "Dashboard", icon: LayoutDashboard }, { name: "Assessment", icon: ClipboardCheck }, { name: "Asset evaluation", icon: Layers3 }, { name: "Alerts", icon: AlertTriangle }, { name: "Asset condition", icon: Activity }, { name: "Asset register", icon: Database }, { name: "Inspection records", icon: ShieldCheck }, { name: "Corrosion Mitigation and Monitoring", icon: Waves }, { name: "Production data", icon: Gauge }] },
  { label: "MANAGE", items: [{ name: "Data integration", icon: Layers3 }, { name: "Reports", icon: FileSpreadsheet }, { name: "Work programs", icon: Wrench }] },
];

export default function Home() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<{ id: string; name: string; email: string; role: "admin" | "inspector" | "viewer"; mustChangePassword: boolean } | null>(null);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(payload => { if (payload?.success) setCurrentUser(payload.user); })
      .catch(() => setCurrentUser(null));
  }, []);
  const [active, setActive] = useState("Dashboard");
  const [openWorkProgramId, setOpenWorkProgramId] = useState<string | null>(null);
  useEffect(() => {
    if (!currentUser) return;
    const params = new URLSearchParams(window.location.search);
    const targetPage = params.get("page");
    if (targetPage && canAccessPage(currentUser.role, targetPage)) setActive(targetPage);
    const requestedId = params.get("workProgramId");
    if (requestedId && /^\d{1,18}$/.test(requestedId)) setOpenWorkProgramId(requestedId);
  }, [currentUser]);
  const clearOpenWorkProgramId = useCallback(() => setOpenWorkProgramId(null), []);
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const openAsset = (assetId: string) => { setSelectedAssetId(assetId); setActive("Asset detail"); setSidebarOpen(false); };
  const openPage = (page: string) => { setActive(page); setSidebarOpen(false); };
  const [assessmentFilter, setAssessmentFilter] = useState<FitStatus | "">("");
  const openAssessment = (filter?: FitStatus) => { setAssessmentFilter(filter ?? ""); setActive("Assessment"); setSidebarOpen(false); };
  const [assets, setAssets] = useState<Asset[]>([]);
const [assetsLoading, setAssetsLoading] = useState(true);
const [assetsError, setAssetsError] = useState("");
  const [query, setQuery] = useState("");
  const refreshAssets = useCallback(async () => {
    setAssetsLoading(true);
    setAssetsError("");
    try {
      const response = await fetch("/api/assets", { cache: "no-store" });
      if (!response.ok) throw new Error("Failed to fetch assets");
      const result = await response.json();
      if (!result.success || !Array.isArray(result.data)) {
        throw new Error(result.message ?? "Invalid asset response");
      }
      setAssets((result.data as Asset[]).map(normalizeAsset));
    } catch (error) {
      console.error("Asset loading error:", error);
      setAssetsError("Unable to load assets from Neon.");
    } finally {
      setAssetsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAssets();
  }, [refreshAssets]);
  const [department, setDepartment] = useState("All departments");
  const [period, setPeriod] = useState("Last 30 days");
  const [notice, setNotice] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const filtered = useMemo(
  () =>
    assets.filter(
      (a) =>
        (department === "All departments" ||
          a.department === department) &&
        (a.asset_name.toLowerCase().includes(query.toLowerCase()) ||
          a.asset_id.toLowerCase().includes(query.toLowerCase()))
    ),
  [assets, department, query]
);
  const registeredAssets = useMemo<RegisteredAsset[]>(() => assets.map((asset) => ({
    id: asset.asset_id,
    name: asset.asset_name,
    area: asset.area ?? "—",
    department: asset.department,
    type: asset.asset_type,
    materialType: asset.material_type ?? null,
    nominalThickness: asset.nominal_thickness,
  })), [assets]);

  const notify = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(""), 2800); };
  const visibleNavGroups = currentUser
    ? navGroups
        .map(group => ({ ...group, items: group.items.filter(item => canAccessPage(currentUser.role, item.name)) }))
        .filter(group => group.items.length > 0)
    : [];
  const activePage = currentUser && canAccessPage(currentUser.role, active) ? active : "Dashboard";
  const title = activePage;
  return (
    <main className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Activity size={19} strokeWidth={2.5}/></div>
          <div><div className="brand-name">Perusahaan Migas BUMN di Kalimantan Timur</div><div className="brand-sub">WORKSPACE INSPEKSI & INTEGRITAS ASET</div></div>
          <button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="workspace-switch"><div className="workspace-avatar">M</div><div className="workspace-copy"><strong>Perusahaan Migas BUMN di Kalimantan Timur</strong><span>Workspace inspeksi</span></div><ChevronDown size={15}/></div>
        <div className="nav-scroll">
          {currentUser ? visibleNavGroups.map(group => <div className="nav-group" key={group.label}><div className="nav-label">{group.label}</div>{group.items.map(item => <button key={item.name} className={`nav-item ${activePage === item.name ? "active" : ""}`} onClick={() => { if (!canAccessPage(currentUser.role, item.name)) return; setActive(item.name); setSidebarOpen(false); }}><item.icon size={17}/><span>{item.name}</span>{item.name === "Data integration" && <span className="nav-dot"/>}</button>)}</div>) : <div className="nav-label">Loading access permissions…</div>}
          {currentUser && hasPermission(currentUser.role, "manage_users") && <button className="nav-item" onClick={() => router.push("/admin/users")}><ShieldCheck size={17}/><span>User management</span></button>}
        </div>
        <div className="sidebar-bottom">
          <div className="system-status"><span className={`status-pulse ${assetsLoading ? "checking" : assetsError ? "offline" : "online"}`}/><div><strong>Database status</strong><small>{assetsLoading ? "Checking Neon…" : assetsError ? "Unavailable" : "Neon connected"}</small></div><ChevronRight size={14}/></div>
          <button className="nav-item"><Settings2 size={17}/><span>Settings</span></button>
          <button className="nav-item"><CircleHelp size={17}/><span>Help & support</span></button>
          <div className="profile"><div className="profile-avatar">{currentUser?.name?.slice(0, 2).toUpperCase() ?? "PH"}</div><div className="profile-copy"><strong>{currentUser?.name ?? "Signed in user"}</strong><span>{currentUser?.role ?? "Loading account"}</span></div><button className="profile-logout" type="button" aria-label="Log out" onClick={async () => { try { await fetch("/api/auth/logout", { method: "POST" }); } finally { router.replace("/login"); router.refresh(); } }}><LogOut size={15}/><span>Log out</span></button></div>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="icon-button menu-toggle" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu size={19}/></button><div className="breadcrumb">Workspace <ChevronRight size={13}/> <strong>{title}</strong></div></div>
          <div className="topbar-right"><div className="topbar-date"><CalendarDays size={15}/> {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</div>{currentUser && <NotificationsBell />}<div className="top-avatar">{currentUser?.name?.slice(0, 2).toUpperCase() ?? "PH"}</div></div>
        </header>

        <div className="page-content">
          <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line"/> ASSET INTEGRITY / COMMAND CENTER</div><h1>{title === "Dashboard" ? <>Asset integrity dashboard<span className="wave">.</span></> : title}</h1><p className="page-subtitle">{activePage === "Dashboard" ? "Key performance indicators for management reporting, fed by the Assessment page and the engineer pages." : activePage === "Assessment" ? "Fit-for-purpose conclusions and remaining life for every asset. These results feed the Dashboard." : activePage === "Asset evaluation" ? "Inspection and production evaluation per asset, with filters and export, for engineers." : `Explore and manage ${activePage.toLowerCase()} across the inspection workspace.`}</p></div></div>

          <div className="filter-row"><div className="filter-context"><span className="live-indicator"/> DATABASE-BACKED WORKSPACE <span className="filter-separator">/</span> <span>Values retrieved from Neon</span></div><div className="filters"><label className="select-wrap"><Filter size={14}/><select aria-label="Facility type" value={department} onChange={e => setDepartment(e.target.value)}><option value="All departments">All facility types</option><option value="Pipeline">Pipeline</option><option value="Surface Facility">Surface Facility</option></select><ChevronDown size={13}/></label><label className="select-wrap"><CalendarDays size={14}/><select value={period} onChange={e => setPeriod(e.target.value)}><option>Last 30 days</option><option>Last 7 days</option><option>Last 90 days</option></select><ChevronDown size={13}/></label></div></div>

          {activePage === "Dashboard" ? <DashboardView assets={registeredAssets} assetsLoading={assetsLoading} assetsError={assetsError} department={department} onOpenAssessment={openAssessment} onOpenPage={openPage}/> : activePage === "Assessment" ? <AssessmentView assets={registeredAssets} assetsLoading={assetsLoading} assetsError={assetsError} department={department} canExport={!!currentUser && canPerformAction(currentUser.role, "export_reports")} notify={notify} onOpenAsset={openAsset} initialFilter={assessmentFilter}/> : activePage === "Asset evaluation" ? <UnifiedInsightsView department={department} notify={notify} canExport={!!currentUser && canPerformAction(currentUser.role, "export_reports")} onOpenAlerts={() => openPage("Alerts")} onOpenAsset={openAsset}/> : activePage === "Reports" ? <ReportsView assets={registeredAssets} assetsLoading={assetsLoading} assetsError={assetsError} department={department} canExport={!!currentUser && canPerformAction(currentUser.role, "export_reports")} notify={notify} onOpenAsset={openAsset}/> : activePage === "Asset register" ? (
  <AssetManagement
    assets={assets}
    filteredAssets={filtered}
    loading={assetsLoading}
    error={assetsError}
    query={query}
    onQueryChange={setQuery}
    canCreate={!!currentUser && canPerformAction(currentUser.role, "create_asset")}
    canEdit={!!currentUser && canPerformAction(currentUser.role, "update_asset")}
    onSaved={refreshAssets}
    notify={notify}
  />
) : activePage === "Production data" ? <ProductionView assets={registeredAssets} department={department} period={period} notify={notify}/>
          : activePage === "Inspection records" ? <>{department === "Pipeline" && <DataImportWorkspace knownAssetIds={assets.map(a => a.asset_id)} canImport={!!currentUser && canPerformAction(currentUser.role, "import_pipeline_inspections")} canImportMonitoring={!!currentUser && canPerformAction(currentUser.role, "create_monitoring_record")} onInspectionImported={n => notify(`${n} pipeline inspection records saved to Neon.`)} onMonitoringImported={n => notify(`${n} corrosion monitoring records saved to Neon.`)} />}<InspectionView assets={registeredAssets} department={department} period={period} notify={notify}/></> : activePage === "Corrosion Mitigation and Monitoring" ? <MonitoringView assets={registeredAssets} department={department} canWrite={!!currentUser && canPerformAction(currentUser.role, "create_monitoring_record")} notify={notify}/>
          : activePage === "Work programs" ? <WorkProgramsView assets={assets} assetsLoading={assetsLoading} assetsError={assetsError} canManage={!!currentUser && hasPermission(currentUser.role, "manage_work_programs")} notify={notify} openProgramId={openWorkProgramId} onOpenProgramHandled={clearOpenWorkProgramId}/>
          : activePage === "Asset condition" ? <AssetConditionView assets={registeredAssets} assetsLoading={assetsLoading} assetsError={assetsError} department={department} period={period} notify={notify} initialCondition="All" onBack={() => setActive("Dashboard")} onOpenAsset={openAsset}/>
          : activePage === "Alerts" ? <AlertsView assets={registeredAssets} assetsLoading={assetsLoading} assetsError={assetsError} department={department} canReview={!!currentUser && canPerformAction(currentUser.role, "review_alert")} notify={notify} onOpenAsset={openAsset} onOpenWorkPrograms={() => openPage("Work programs")}/>
          : activePage === "Asset detail" ? <AssetDetailView assets={registeredAssets} assetsLoading={assetsLoading} assetsError={assetsError} assetId={selectedAssetId} onSelectAsset={setSelectedAssetId} notify={notify} onOpenAlerts={() => openPage("Alerts")} onOpenWorkPrograms={() => openPage("Work programs")}/>
          : <section className="panel placeholder-panel"><div className="placeholder-icon"><Command size={25}/></div><div className="panel-kicker">{activePage.toUpperCase()}</div><h2>{activePage} workspace</h2><p>This section is not connected to an active backend workflow yet. No sample records are generated for this view.</p><button className="button button-primary" onClick={() => setActive("Dashboard")}>Back to dashboard</button></section>}
          <footer className="footer"><span>PERUSAHAAN MIGAS BUMN DI KALIMANTAN TIMUR <span className="footer-sep">/</span> INTERNAL WORKSPACE</span><span>Database-backed workspace · Neon records</span><span>v0.1.0</span></footer>
        </div>
      </section>
      {notice && <div className="toast"><CheckCircle2 size={17}/>{notice}</div>}
    </main>
  );
}

function Metric({label,value,change,icon,tone,trend}:{label:string;value:string;change:string;icon:React.ReactNode;tone:string;trend:string}) { return <div className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><div className="metric-value">{value}</div><div className="metric-change"><span className={trend==="up"?"trend-up":"trend-down"}>{trend==="up"?<ArrowUpRight size={14}/>:<ArrowDownRight size={14}/>}</span>{change}</div></div>; }
function Legend({color,label,value,count,onOpen}:{color:string;label:string;value:string;count:string;onOpen?:(condition:string)=>void}) { return <div className={`legend-row ${onOpen?"clickable":""}`} {...(onOpen?{role:"button",tabIndex:0,onClick:()=>onOpen(label),onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==="Enter")onOpen(label);}}:{})}><span className={`legend-dot ${color}`}/><span className="legend-label">{label}<small>{count}</small></span><strong>{value}</strong></div>; }
function Status({status}:{status:string}) { const cls=status.toLowerCase().replace(" ","-"); return <span className={`status-pill ${cls}`}><i/>{status}</span>; }
function Source({icon,name,detail,status,tone}:{icon:React.ReactNode;name:string;detail:string;status:string;tone:string}) { return <div className="source-row"><span className="source-icon">{icon}</span><span className="source-copy"><strong>{name}</strong><small>{detail}</small></span><span className={`source-status ${tone}`}><i/>{status}</span></div>; }
function Followup({color,title,detail,time}:{color:string;title:string;detail:string;time:string}) { return <div className="followup-row"><span className={`followup-icon ${color}`}><AlertTriangle size={15}/></span><span className="followup-copy"><strong>{title}</strong><small>{detail}</small></span><span className="followup-time">{time}</span></div>; }
