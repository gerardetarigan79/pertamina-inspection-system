"use client";

import { useState, type FormEvent } from "react";
import { Pencil, Plus, Save, X } from "lucide-react";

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

  function beginCreate() {
    setEditingId(null);
    setDraft(emptyDraft());
    setFormError("");
    setDialogOpen(true);
  }

  function beginEdit(asset: AssetRecord) {
    setEditingId(asset.asset_id);
    setDraft(toDraft(asset));
    setFormError("");
    setDialogOpen(true);
  }

  function closeDialog() {
    if (saving) return;
    setDialogOpen(false);
    setEditingId(null);
    setFormError("");
  }

  function set<K extends keyof AssetDraft>(key: K, value: AssetDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!(editingId ? canEdit : canCreate) || saving) return;
    setFormError("");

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
        ? (changedId ? "Asset updated. Linked records now use the new asset ID." : "Asset updated successfully.")
        : "Asset added successfully.");
      setDialogOpen(false);
      setEditingId(null);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Unable to save asset.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="panel table-panel">
        <div className="panel-heading table-heading">
          <div>
            <div className="panel-kicker">DATABASE / ASSET REGISTER</div>
            <h2>All registered assets</h2>
            <p>Assets retrieved directly from the Neon database</p>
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
                  <th>ASSET / PIPELINE</th><th>AREA</th><th>CATEGORY</th><th>MATERIAL</th>
                  <th>WALL THICKNESS</th><th>OPERATING PRESSURE</th><th>CONDITION</th><th>LAST INSPECTION</th>
                  {canEdit && <th>ACTIONS</th>}
                </tr></thead>
                <tbody>
                  {filteredAssets.map(asset => (
                    <tr key={asset.asset_id}>
                      <td><div className="asset-name">{asset.asset_name}</div><div className="asset-id">{asset.asset_id}</div></td>
                      <td>{asset.area || "—"}</td>
                      <td><span className="discipline-tag">{asset.department}</span></td>
                      <td>{asset.material_type ?? "—"}</td>
                      <td className="numeric">{asset.latest_thickness != null ? `${Number(asset.latest_thickness).toFixed(2)} mm` : "—"}</td>
                      <td className="numeric">{asset.operating_pressure != null ? `${Number(asset.operating_pressure).toFixed(1)} bar` : "—"}</td>
                      <td><Status status={asset.condition ?? "Unknown"}/></td>
                      <td className="date-cell">{asset.last_inspection_date ? new Date(asset.last_inspection_date).toLocaleDateString("en-GB", {day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}) : "—"}</td>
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
                <label>Asset name *<input required minLength={2} maxLength={200} value={draft.assetName} onChange={e=>set("assetName",e.target.value)} /></label>
                <label>Asset type *<input required minLength={2} maxLength={100} value={draft.assetType} onChange={e=>set("assetType",e.target.value)} placeholder="e.g. Pipeline"/></label>
                <label>Area *<input required maxLength={120} value={draft.area} onChange={e=>set("area",e.target.value)} /></label>
                <label>Category *<select required value={draft.department} onChange={e=>set("department",e.target.value as AssetDraft["department"])}><option value="Pipeline">Pipeline</option><option value="Surface Facility">Surface Facility</option></select></label>
                <label>Material type<input maxLength={100} value={draft.materialType} onChange={e=>set("materialType",e.target.value)} placeholder="Optional"/></label>
                <label>Nominal thickness (mm)<input type="number" min="0" step="any" value={draft.nominalThickness} onChange={e=>set("nominalThickness",e.target.value)} /></label>
                <label>Latest thickness (mm)<input type="number" min="0" step="any" value={draft.latestThickness} onChange={e=>set("latestThickness",e.target.value)} /></label>
                <label>Operating pressure (bar)<input type="number" min="0" step="any" value={draft.operatingPressure} onChange={e=>set("operatingPressure",e.target.value)} /></label>
                <label>Condition<input maxLength={50} value={draft.condition} onChange={e=>set("condition",e.target.value)} placeholder="Optional"/></label>
                <label>Last inspection date<input type="date" value={draft.lastInspectionDate} onChange={e=>set("lastInspectionDate",e.target.value)} /></label>
              </div>

              {editingId && editingId !== draft.assetId.trim() && <p className="asset-id-change-note">Changing the asset ID also updates linked production, inspection, pipeline-inspection, and corrosion-monitoring records. The new ID must be unique.</p>}
              {formError && <p className="auth-error" role="alert">{formError}</p>}

              <footer className="asset-dialog-actions">
                <button type="button" className="button button-quiet" onClick={closeDialog} disabled={saving}><X size={14}/> Cancel</button>
                <button type="submit" className="button button-primary" disabled={saving}><Save size={14}/>{saving ? "Saving..." : editingId ? "Save changes" : "Add asset"}</button>
              </footer>
            </form>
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
