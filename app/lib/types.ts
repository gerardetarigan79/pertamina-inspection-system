export type Department = "Pipeline" | "Surface Facility";
export type InspectionCategory = "thickness" | "visual" | "drone" | "painting";

export type RegisteredAsset = {
  id: string; // unified asset_id
  name: string;
  area: string;
  department: string;
  type: string;
  materialType?: string | null;
  nominalThickness?: number | null;
};

/** Production operating parameters, one record per asset_id per day (US-02). */
export type ProductionRecord = {
  assetId: string;
  date: string; // YYYY-MM-DD
  pressure: number; // bar
  temperature: number; // °C
  gas: number; // MMSCFD
  water: number; // BWPD
  oil: number; // BOPD
  co2Content: number | null; // mol% (nullable when source does not provide it)
  source: string;
};

/** Surface facility inspection record from SAP, one per TML per inspection (US-03). */
export type InspectionRecord = {
  assetId: string;
  category: InspectionCategory;
  date: string; // YYYY-MM-DD
  tml: string; // thickness measurement location
  method: string;
  nominalMm: number;
  measuredMm: number;
  corrosionType: string;
  depthMm: number;
  lengthMm: number;
  widthMm: number;
  notification: string; // SAP notification number
  team: string;
  source: string;
};

export type CorrosionWorkflow = "Corrosion Inhibitor Injection" | "Corrosion Coupon Reading" | "Water sampling" | "Cathodic Potential Reading" | "Close Interval Potential Reading" | "Transformer Rectifier Reading";

/** Typed corrosion mitigation/monitoring record. Workflow-specific fields are nullable when inapplicable. */
export type MonitoringRecord = {
  id: string;
  workflow: CorrosionWorkflow;
  assetId: string;
  date: string; // YYYY-MM-DD
  couponId: string | null;
  couponInitialG: number | null;
  couponFinalG: number | null;
  exposureDays: number | null;
  inhibitor: string;
  injectedL: number | null; // inhibitor volume injected
  injectionRateLpd: number | null; // measured injection rate, L/day
  notes: string;
  source: string;
  samplingPoint?: string | null; ph?: number | null; chlorideMgL?: number | null; dissolvedIronMgL?: number | null;
  scope?: string | null; referenceElectrode?: string | null; potentialMv?: number | null; chainageM?: number | null;
  outputVoltageV?: number | null; outputCurrentA?: number | null;
};

/** Raw payload contracts for configured external source adapters. */
export type RawProduction = {
  asset_tag: string;
  reading_date: string;
  pressure_bar: number;
  temperature_c: number;
  gas_mmscfd: number;
  water_bwpd: number;
  oil_bopd: number;
};

export type RawInspection = {
  equipment_id: string;
  inspection_date: string;
  tml_id: string;
  method: string;
  nominal_wt_mm: number;
  measured_wt_mm: number;
  corrosion_type: string;
  corrosion_depth_mm: number;
  corrosion_length_mm: number;
  corrosion_width_mm: number;
  notification_no: string;
  inspector_team: string;
};

export type SyncResult = {
  at: string; // ISO timestamp of the sync run
  window: { from: string; to: string };
  fetched: number;
  added: number;
  updated: number;
  unchanged: number;
  unlinked: string[]; // source ids that are not in the asset register
};

export type SourceState<T> = { records: T[]; result: SyncResult | null };
