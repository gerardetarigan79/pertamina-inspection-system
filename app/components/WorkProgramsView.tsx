"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle, CheckCircle2, ClipboardCheck,
  Pencil, Plus, Search, X,
} from "lucide-react";

type AssetOption = {
  asset_id: string;
  asset_name: string;
  department: "Pipeline" | "Surface Facility";
  area: string;
};

type WorkProgramStatus = "Planned" | "In Progress" | "Completed" | "On Hold" | "Cancelled";

type WorkProgram = {
  id: string;
  assetId: string;
  assetName: string;
  department: string;
  findingDescription: string;
  findingReference: string | null;
  workDescription: string;
  pic: string;
  dueDate: string;
  status: WorkProgramStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
};

type Draft = {
  assetId: string;
  findingDescription: string;
  findingReference: string;
  workDescription: string;
  pic: string;
  dueDate: string;
  status: WorkProgramStatus;
};

type Props = {
  assets: AssetOption[];
  assetsLoading: boolean;
  assetsError: string;
  canManage: boolean;
  notify: (message: string) => void;
  openProgramId?: string | null;
  onOpenProgramHandled?: () => void;
};

const STATUSES: WorkProgramStatus[] = ["Planned", "In Progress", "Completed", "On Hold", "Cancelled"];

const emptyDraft = (firstAssetId = ""): Draft => ({
  assetId: firstAssetId,
  findingDescription: "",
  findingReference: "",
  workDescription: "",
  pic: "",
  dueDate: "",
  status: "Planned",
});

function formatDate(value: string): string {
  return new Date(value + "T00:00:00").toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
  });
}

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function statusClass(status: WorkProgramStatus): string {
  return status.toLowerCase().replaceAll(" ", "-");
}

export default function WorkProgramsView({
  assets, assetsLoading, assetsError, canManage, notify, openProgramId = null, onOpenProgramHandled = () => {},
}: Props) {
  const [programs, setPrograms] = useState<WorkProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const refreshPrograms = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/work-programs", { cache: "no-store" });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success || !Array.isArray(result.programs)) {
        throw new Error(result?.message ?? "Unable to load work programs.");
      }
      setPrograms(result.programs as WorkProgram[]);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unable to load work programs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPrograms();
  }, [refreshPrograms]);

  const today = localToday();
  const stats = useMemo(() => ({
    total: programs.length,
    active: programs.filter(item => item.status === "Planned" || item.status === "In Progress" || item.status === "On Hold").length,
    inProgress: programs.filter(item => item.status === "In Progress").length,
    completed: programs.filter(item => item.status === "Completed").length,
    overdue: programs.filter(item => item.dueDate < today && item.status !== "Completed" && item.status !== "Cancelled").length,
  }), [programs, today]);

  const filteredPrograms = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return programs.filter(item => {
      const matchesStatus = statusFilter === "All statuses" || item.status === statusFilter;
      const searchable = [
        item.assetId, item.assetName, item.findingDescription, item.findingReference ?? "",
        item.workDescription, item.pic,
      ].join(" ").toLowerCase();
      return matchesStatus && (!normalizedQuery || searchable.includes(normalizedQuery));
    });
  }, [programs, query, statusFilter]);

  function beginCreate() {
    setEditingId(null);
    setDraft(emptyDraft(assets[0]?.asset_id ?? ""));
    setFormError("");
    setDialogOpen(true);
  }

  const beginEdit = useCallback((item: WorkProgram) => {
    setEditingId(item.id);
    setDraft({
      assetId: item.assetId,
      findingDescription: item.findingDescription,
      findingReference: item.findingReference ?? "",
      workDescription: item.workDescription,
      pic: item.pic,
      dueDate: item.dueDate,
      status: item.status,
    });
    setFormError("");
    setDialogOpen(true);
  }, []);

  useEffect(() => {
    if (!openProgramId || loading || loadError) return;
    const target = programs.find(item => item.id === openProgramId);
    if (target && canManage) beginEdit(target);
    onOpenProgramHandled();
  }, [openProgramId, loading, loadError, programs, canManage, onOpenProgramHandled, beginEdit]);

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function closeDialog() {
    if (saving) return;
    setDialogOpen(false);
    setEditingId(null);
    setFormError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || saving) return;
    setFormError("");

    if (!draft.assetId) {
      setFormError("Select the asset related to this finding.");
      return;
    }
    if (draft.findingDescription.trim().length < 5) {
      setFormError("Describe the finding in at least 5 characters.");
      return;
    }
    if (draft.workDescription.trim().length < 5) {
      setFormError("Describe the corrective work in at least 5 characters.");
      return;
    }
    if (draft.pic.trim().length < 2) {
      setFormError("Enter the person or team responsible for the work.");
      return;
    }
    if (!draft.dueDate) {
      setFormError("Set a target completion date.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(
        editingId ? `/api/work-programs/${encodeURIComponent(editingId)}` : "/api/work-programs",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...draft,
            findingDescription: draft.findingDescription.trim(),
            findingReference: draft.findingReference.trim() || null,
            workDescription: draft.workDescription.trim(),
            pic: draft.pic.trim(),
          }),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        throw new Error(result?.message ?? "Unable to save work program.");
      }

      await refreshPrograms();
      setDialogOpen(false);
      setEditingId(null);
      notify(editingId ? "Work program updated." : "Work program created.");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Unable to save work program.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="wp-stats">
        <article className="wp-stat-card"><span>Total programs</span><strong>{stats.total}</strong><small>All registered follow-ups</small></article>
        <article className="wp-stat-card"><span>Open programs</span><strong>{stats.active}</strong><small>Planned, in progress, or on hold</small></article>
        <article className="wp-stat-card"><span>In progress</span><strong>{stats.inProgress}</strong><small>Work currently underway</small></article>
        <article className="wp-stat-card"><span>Completed</span><strong>{stats.completed}</strong><small>Marked as complete</small></article>
        <article className={`wp-stat-card ${stats.overdue > 0 ? "has-overdue" : ""}`}><span>Overdue</span><strong>{stats.overdue}</strong><small>Past due and not closed</small></article>
      </div>

      {stats.overdue > 0 && (
        <div className="wp-overdue-notice"><AlertTriangle size={16}/><span><strong>{stats.overdue} work program{stats.overdue === 1 ? "" : "s"} overdue.</strong> Review the PIC and revise the due date or update the status.</span></div>
      )}

      <section className="panel table-panel wp-panel">
        <div className="panel-heading table-heading">
          <div>
            <div className="panel-kicker">OPERATIONS / CORRECTIVE ACTIONS</div>
            <h2>Work program register</h2>
            <p>Track findings, assigned responsibilities, deadlines, and execution status</p>
          </div>
          {canManage && (
            <button type="button" className="button button-primary" onClick={beginCreate} disabled={assetsLoading || assets.length === 0}>
              <Plus size={15}/> Create work program
            </button>
          )}
        </div>

        {assetsError && <p className="wp-inline-error">{assetsError} Work programs require a registered asset.</p>}

        <div className="wp-toolbar">
          <label className="wp-search">
            <Search size={15}/>
            <input aria-label="Search work programs" placeholder="Search asset, finding, work, or PIC..." value={query} onChange={event => setQuery(event.target.value)}/>
          </label>
          <label className="wp-filter">
            <span>Status</span>
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option>All statuses</option>
              {STATUSES.map(status => <option key={status}>{status}</option>)}
            </select>
          </label>
          <span className="result-count">{filteredPrograms.length} programs found</span>
        </div>

        <div className="table-scroll">
          {loading ? <div className="empty-state">Loading work programs...</div>
            : loadError ? <div className="empty-state wp-load-error">{loadError}</div>
            : filteredPrograms.length === 0 ? <div className="empty-state">{programs.length === 0 ? "No work programs yet. Create one to start tracking a finding." : "No work programs match the selected filters."}</div>
            : (
              <table className="wp-table">
                <thead><tr>
                  <th>ASSET / FINDING</th>
                  <th>CORRECTIVE WORK</th>
                  <th>PIC</th>
                  <th>DUE DATE</th>
                  <th>STATUS</th>
                  {canManage && <th>ACTIONS</th>}
                </tr></thead>
                <tbody>
                  {filteredPrograms.map(item => {
                    const overdue = item.dueDate < today && item.status !== "Completed" && item.status !== "Cancelled";
                    return (
                      <tr key={item.id}>
                        <td className="wp-finding-cell">
                          <strong>{item.assetName}</strong>
                          <small>{item.assetId} · {item.department}</small>
                          <p>{item.findingDescription}</p>
                          {item.findingReference && <small className="wp-reference">Ref: {item.findingReference}</small>}
                        </td>
                        <td className="wp-work-cell">{item.workDescription}</td>
                        <td className="wp-pic-cell">{item.pic}</td>
                        <td className="wp-date-cell"><span>{formatDate(item.dueDate)}</span>{overdue && <small className="wp-overdue-label">Overdue</small>}</td>
                        <td><span className={`wp-status ${statusClass(item.status)}`}>{item.status}</span></td>
                        {canManage && <td><button type="button" className="wp-edit-button" onClick={() => beginEdit(item)} aria-label={`Edit work program for ${item.assetId}`}><Pencil size={13}/> Edit</button></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
        </div>
        <div className="table-footer"><span>Showing <strong>{filteredPrograms.length}</strong> of <strong>{programs.length}</strong> work programs</span><span><ClipboardCheck size={13}/> Last refreshed from Neon</span></div>
      </section>

      {dialogOpen && (
        <div className="wp-dialog-backdrop">
          <section className="wp-dialog" role="dialog" aria-modal="true" aria-labelledby="wp-dialog-title">
            <header className="asset-dialog-heading">
              <div><span className="panel-kicker">CORRECTIVE ACTION TRACKING</span><h2 id="wp-dialog-title">{editingId ? "Edit work program" : "Create work program"}</h2><p>Link an inspection finding to its responsible person and target completion date.</p></div>
              <button type="button" className="icon-button" onClick={closeDialog} disabled={saving} aria-label="Close dialog"><X size={18}/></button>
            </header>

            <form onSubmit={submit}>
              <div className="wp-form-grid">
                <label className="wp-field wp-field-wide">Related asset *
                  <select required value={draft.assetId} onChange={event => updateDraft("assetId", event.target.value)} disabled={assetsLoading || assets.length === 0}>
                    <option value="">Select an asset</option>
                    {assets.map(asset => <option key={asset.asset_id} value={asset.asset_id}>{asset.asset_id} — {asset.asset_name} ({asset.department})</option>)}
                  </select>
                </label>
                <label className="wp-field wp-field-wide">Finding / observation *
                  <textarea required minLength={5} maxLength={2000} rows={3} value={draft.findingDescription} onChange={event => updateDraft("findingDescription", event.target.value)} placeholder="Describe the inspection finding that requires follow-up."/>
                </label>
                <label className="wp-field wp-field-wide">Finding reference <span>(optional)</span>
                  <input maxLength={120} value={draft.findingReference} onChange={event => updateDraft("findingReference", event.target.value)} placeholder="SAP notification number, TML ID, or inspection reference"/>
                </label>
                <label className="wp-field wp-field-wide">Corrective work description *
                  <textarea required minLength={5} maxLength={2000} rows={3} value={draft.workDescription} onChange={event => updateDraft("workDescription", event.target.value)} placeholder="Describe the work required to address the finding."/>
                </label>
                <label className="wp-field">PIC / responsible person *
                  <input required minLength={2} maxLength={160} value={draft.pic} onChange={event => updateDraft("pic", event.target.value)} placeholder="Person or team responsible"/>
                </label>
                <label className="wp-field">Target completion date *
                  <input type="date" required value={draft.dueDate} onChange={event => updateDraft("dueDate", event.target.value)}/>
                </label>
                <label className="wp-field wp-field-wide">Status
                  <select value={draft.status} onChange={event => updateDraft("status", event.target.value as WorkProgramStatus)}>
                    {STATUSES.map(status => <option key={status}>{status}</option>)}
                  </select>
                </label>
              </div>
              {formError && <p className="auth-error" role="alert">{formError}</p>}
              <footer className="asset-dialog-actions">
                <button type="button" className="button button-quiet" onClick={closeDialog} disabled={saving}><X size={14}/> Cancel</button>
                <button type="submit" className="button button-primary" disabled={saving || assetsLoading || assets.length === 0}><CheckCircle2 size={14}/>{saving ? "Saving..." : editingId ? "Save changes" : "Create program"}</button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
