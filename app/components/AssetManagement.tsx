"use client";

import { useState, type FormEvent } from "react";
import { Clock3, History, Pencil, Plus, Save, X } from "lucide-react";

type AssetRecord = {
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

type AssetDraft = {
  assetId: string;
  assetName: string;
  assetType: string;
  area: string;
  department: "Pipeline" | "Surface Facility";
  materialType: string;
  nominalThickness: string;
  latestThickness: string;
  operatingPressure: string;
  condition: string;
  lastInspectionDate: string;
};

type ChangeHistoryItem = {
  id: string;
  changeType: "create" | "update";
  reason: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown>;
  changedAt: string;
  changedByName: string;
  changedByEmail: string;
};

type Props = {
  assets: AssetRecord[];
  filteredAssets: AssetRecord[];
  loading: boolean;
  error: string;
  query: string;
  onQueryChange: (value: string) => void;
  canCreate: boolean;
  canEdit: boolean;
  onSaved: () => Promise<void>;
  notify: (message: string) => void;
};

const emptyDraft = (): AssetDraft => ({
  assetId: "",
  assetName: "",
  assetType: "",
  area: "",
  department: "Pipeline",
  materialType: "",
  nominalThickness: "",
  latestThickness: "",
  operatingPressure: "",
  condition: "",
  lastInspectionDate: "",
});

function toDraft(asset: AssetRecord): AssetDraft {
  return {
    assetId: asset.asset_id,
    assetName: asset.asset_name,
    assetType: asset.asset_type,
    area: asset.area,
    department: asset.department,
    materialType: asset.material_type ?? "",
    nominalThickness: asset.nominal_thickness == null ? "" : String(asset.nominal_thickness),
    latestThickness: asset.latest_thickness == null ? "" : String(asset.latest_thickness),
    operatingPressure: asset.operating_pressure == null ? "" : String(asset.operating_pressure),
    condition: asset.condition ?? "",
    lastInspectionDate: asset.last_inspection_date ? String(asset.last_inspection_date).slice(0, 10) : "",
  };
}

function numberOrNull(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

export default function AssetManagement({
  assets, filteredAssets, loading, error, query, onQueryChange, canCreate, canEdit, onSaved, notify,
}: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<AssetDraft>(emptyDraft);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [changeReason, setChangeReason] = useState("");
  const [historyAssetId, setHistoryAssetId] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<ChangeHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  function beginCreate() {
    setEditingId(null);
    setDraft(emptyDraft());
    setFormError("");
    setChangeReason("");
    setDialogOpen(true);
  }

  function beginEdit(asset: AssetRecord) {
    setEditingId(asset.asset_id);
    setDraft(toDraft(asset));
    setFormError("");
    setChangeReason("");
    setDialogOpen(true);
  }

  function closeDialog() {
    if (saving) return;
    setDialogOpen(false);
    setEditingId(null);
    setFormError("");
    setChangeReason("");
  }

  function set<K extends keyof AssetDraft>(key: K, value: AssetDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!(editingId ? canEdit : canCreate) || saving) return;
    setFormError("");
    if (changeReason.trim().length < 10 || changeReason.trim().length > 1000) {
      setFormError("Provide a reason for this change (10–1000 characters).");
      return;
    }

    const numericValues = [draft.nominalThickness, draft.latestThickness, draft.operatingPressure];
    if (numericValues.some(value => value.trim() !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0))) {
      setFormError("Thickness and pressure values must be valid non-negative numbers.");
      return;
    }

    const payload = {
      ...draft,
      materialType: draft.materialType.trim() || null,
      nominalThickness: numberOrNull(draft.nominalThickness),
      latestThickness: numberOrNull(draft.latestThickness),
      operatingPressure: numberOrNull(draft.operatingPressure),
      condition: draft.condition.trim() || null,
      lastInspectionDate: draft.lastInspectionDate || null,
      reason: changeReason.trim(),
    };

    setSaving(true);
    try {
      const endpoint = editingId
        ? "/api/assets/" + encodeURIComponent(editingId)
        : "/api/assets";
      const response = await fetch(endpoint, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        throw new Error(result?.message ?? "Unable to save asset.");
      }

      const changedId = editingId !== null && editingId !== draft.assetId.trim();
      await onSaved();
      notify(editingId
        ? (result.historyEvents === 0
          ? "No data changes detected. No history entry was created."
          : changedId ? "Asset corrected. Linked records now use the new asset ID and the reason was recorded."
          : "Asset corrected and change history recorded.")
        : "Asset added and registration reason recorded.");
      setDialogOpen(false);
      setEditingId(null);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Unable to save asset.");
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(asset: AssetRecord) {
    setHistoryAssetId(asset.asset_id);
    setHistoryItems([]);
    setHistoryError("");
    setHistoryLoading(true);
    try {
      const response = await fetch("/api/assets/" + encodeURIComponent(asset.asset_id) + "/history", { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        throw new Error(result?.message ?? "Unable to load change history.");
      }
      setHistoryItems(result.history as ChangeHistoryItem[]);
    } catch (cause) {
      setHistoryError(cause instanceof Error ? cause.message : "Unable to load change history.");
    } finally {
      setHistoryLoading(false);
    }
  }

  function closeHistory() {
    setHistoryAssetId(null);
    setHistoryItems([]);
    setHistoryError("");
  }

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-heading table-heading">
          <div>
            <div className="panel-kicker">DATABASE / ASSET REGISTER</div>
            <h2>Equipment register</h2>
            <p>Register each pipeline or surface facility equipment item separately.</p>
          </div>
          <div className="asset-management-heading">
            <span className="source-count">{assets.length} TOTAL ASSETS</span>
            {canCreate && <button type="button" className="button button-primary" onClick={beginCreate}><Plus size={15}/> Add asset</button>}
          </div>
        </div>

        <div className="table-toolbar">
          <div className="search-box">
            <input
              aria-label="Search asset name or ID"
              placeholder="Search asset name or ID..."
              value={query}
              onChange={event => onQueryChange(event.target.value)}
            />
          </div>
          <span className="result-count">{filteredAssets.length} assets found</span>
        </div>

        <div className="table-scroll">
          {loading ? <div className="empty-state">Loading assets...</div>
            : error ? <div className="empty-state">{error}</div>
            : (
              <table>
                <thead><tr>
                  <th>EQUIPMENT / ASSET ID</th><th>AREA</th><th>FACILITY TYPE</th><th>EQUIPMENT TYPE</th><th>MATERIAL</th>
                  <th>WALL THICKNESS</th><th>OPERATING PRESSURE</th><th>CONDITION</th><th>LAST INSPECTION</th>
                  <th>HISTORY</th>{canEdit && <th>ACTIONS</th>}
                </tr></thead>
                <tbody>
                  {filteredAssets.map(asset => (
                    <tr key={asset.asset_id}>
                      <td><div className="asset-name">{asset.asset_name}</div><div className="asset-id">{asset.asset_id}</div></td>
                      <td>{asset.area || "—"}</td>
                      <td><span className="discipline-tag">{asset.department}</span></td>
                      <td>{asset.asset_type}</td>
                      <td>{asset.material_type ?? "—"}</td>
                      <td className="numeric">{asset.latest_thickness != null ? `${Number(asset.latest_thickness).toFixed(2)} mm` : "—"}</td>
                      <td className="numeric">{asset.operating_pressure != null ? `${Number(asset.operating_pressure).toFixed(1)} bar` : "—"}</td>
                      <td><Status status={asset.condition ?? "Unknown"}/></td>
                      <td className="date-cell">{asset.last_inspection_date ? new Date(asset.last_inspection_date).toLocaleDateString("en-GB", {day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}) : "—"}</td>
                      <td><button type="button" className="asset-history-button" onClick={() => void openHistory(asset)} aria-label={`View change history for ${asset.asset_id}`}><History size={14}/> History</button></td>
                      {canEdit && <td><button type="button" className="asset-edit-button" onClick={() => beginEdit(asset)} aria-label={`Edit asset ${asset.asset_id}`}><Pencil size={14}/> Edit</button></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          {!loading && !error && filteredAssets.length === 0 && <div className="empty-state">No assets found.</div>}
        </div>

        <div className="table-footer"><span>Showing <strong>{filteredAssets.length}</strong> of <strong>{assets.length}</strong> database records</span></div>
      </section>

      {dialogOpen && (editingId ? canEdit : canCreate) && (
        <div className="asset-dialog-backdrop">
          <section className="asset-dialog" role="dialog" aria-modal="true" aria-labelledby="asset-dialog-title">
            <header className="asset-dialog-heading">
              <div><span className="panel-kicker">ASSET REGISTER</span><h2 id="asset-dialog-title">{editingId ? "Edit asset" : "Add new asset"}</h2><p>Enter verified asset information. Fields marked * are required.</p></div>
              <button type="button" className="icon-button" onClick={closeDialog} disabled={saving} aria-label="Close"><X size={18}/></button>
            </header>

            <form onSubmit={submit}>
              <div className="asset-form-grid">
                <label>Asset ID *<input required maxLength={100} value={draft.assetId} onChange={e=>set("assetId",e.target.value)} placeholder="e.g. PL-001"/></label>
                <label>{draft.department === "Pipeline" ? "Pipeline label *" : "Asset label *"}<input required pattern={draft.department === "Pipeline" ? "Pipeline [A-Z]+" : "Asset [A-Z]+"} title={draft.department === "Pipeline" ? "Use a generic label such as Pipeline A." : "Use a generic label such as Asset A."} value={draft.assetName} onChange={e=>set("assetName",e.target.value)} placeholder={draft.department === "Pipeline" ? "e.g. Pipeline A" : "e.g. Asset A"} /></label>
                <label>Equipment type *<input required minLength={2} maxLength={100} value={draft.assetType} onChange={e=>set("assetType",e.target.value)} placeholder="e.g. Pump, vessel, tank, pipeline"/></label>
                <label>Field label *<input required pattern="Lapangan [A-Z]+" title="Use a generic label such as Lapangan A." value={draft.area} onChange={e=>set("area",e.target.value)} placeholder="e.g. Lapangan A" /></label>
                <label>Category *<select required value={draft.department} onChange={e=>{const department=e.target.value as AssetDraft["department"];setDraft(current=>({...current,department,assetName:department==="Pipeline"?"Pipeline A":"Asset A"}));}}><option value="Pipeline">Pipeline</option><option value="Surface Facility">Surface Facility</option></select></label>
                <label>Material type<input maxLength={100} value={draft.materialType} onChange={e=>set("materialType",e.target.value)} placeholder="Optional"/></label>
                <label>Nominal thickness (mm)<input type="number" min="0" step="any" value={draft.nominalThickness} onChange={e=>set("nominalThickness",e.target.value)} /></label>
                <label>Latest thickness (mm)<input type="number" min="0" step="any" value={draft.latestThickness} onChange={e=>set("latestThickness",e.target.value)} /></label>
                <label>Operating pressure (bar)<input type="number" min="0" step="any" value={draft.operatingPressure} onChange={e=>set("operatingPressure",e.target.value)} /></label>
                <label>Condition<input maxLength={50} value={draft.condition} onChange={e=>set("condition",e.target.value)} placeholder="Optional"/></label>
                <label>Last inspection date<input type="date" value={draft.lastInspectionDate} onChange={e=>set("lastInspectionDate",e.target.value)} /></label>
              </div>

              {editingId && editingId !== draft.assetId.trim() && <p className="asset-id-change-note">Changing the asset ID also updates linked production, inspection, pipeline-inspection, and corrosion-monitoring records. The new ID must be unique.</p>}
              <label className="asset-reason-field">Reason for {editingId ? "correction" : "registration"} *
                <textarea required minLength={10} maxLength={1000} rows={3} value={changeReason} onChange={event => setChangeReason(event.target.value)} placeholder="Explain why this asset data is being added or corrected (at least 10 characters)." />
                <small>{changeReason.trim().length}/1000 characters · minimum 10</small>
              </label>
              {formError && <p className="auth-error" role="alert">{formError}</p>}

              <footer className="asset-dialog-actions">
                <button type="button" className="button button-quiet" onClick={closeDialog} disabled={saving}><X size={14}/> Cancel</button>
                <button type="submit" className="button button-primary" disabled={saving}><Save size={14}/>{saving ? "Saving..." : editingId ? "Save changes" : "Add asset"}</button>
              </footer>
            </form>
          </section>
        </div>
      )}
      {historyAssetId && (
        <div className="asset-dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeHistory(); }}>
          <section className="asset-history-dialog" role="dialog" aria-modal="true" aria-labelledby="asset-history-title">
            <header className="asset-dialog-heading">
              <div><span className="panel-kicker">AUDIT TRAIL</span><h2 id="asset-history-title">Change history · {historyAssetId}</h2><p>Who changed this asset, when it changed, and why.</p></div>
              <button type="button" className="icon-button" onClick={closeHistory} aria-label="Close history"><X size={18}/></button>
            </header>
            {historyLoading ? <div className="empty-state">Loading change history…</div>
              : historyError ? <p className="auth-error" role="alert">{historyError}</p>
              : historyItems.length === 0 ? <div className="empty-state">No changes have been recorded since audit history was enabled.</div>
              : <div className="asset-history-list">
                {historyItems.map(item => {
                  const labels: Record<string, string> = {
                    asset_id: "Asset ID", asset_name: "Asset name", asset_type: "Asset type",
                    area: "Area", department: "Category", material_type: "Material type",
                    nominal_thickness: "Nominal thickness", latest_thickness: "Latest thickness",
                    operating_pressure: "Operating pressure", condition: "Condition",
                    last_inspection_date: "Last inspection date",
                  };
                  const keys = Object.keys(labels).filter(key =>
                    JSON.stringify(item.oldValues?.[key] ?? null) !== JSON.stringify(item.newValues?.[key] ?? null)
                  );
                  return <article className="asset-history-entry" key={item.id}>
                    <div className="asset-history-meta">
                      <span className={item.changeType === "create" ? "asset-history-type created" : "asset-history-type"}>{item.changeType === "create" ? "Created" : "Corrected"}</span>
                      <span><Clock3 size={13}/> {new Date(item.changedAt).toLocaleString()}</span>
                    </div>
                    <p className="asset-history-reason">{item.reason}</p>
                    <small className="asset-history-actor">Changed by {item.changedByName} · {item.changedByEmail}</small>
                    {keys.length > 0 && <div className="asset-history-diff">
                      {keys.map(key => <div className="asset-history-diff-row" key={key}>
                        <strong>{labels[key]}</strong>
                        <span>{item.oldValues ? String(item.oldValues[key] ?? "—") : "—"}</span>
                        <span aria-hidden="true">→</span>
                        <b>{String(item.newValues[key] ?? "—")}</b>
                      </div>)}
                    </div>}
                  </article>;
                })}
              </div>}
          </section>
        </div>
      )}
    </>
  );
}

function Status({status}:{status:string}) {
  const cls=status.toLowerCase().replace(" ","-");
  return <span className={`status-pill ${cls}`}><i/>{status}</span>;
}
