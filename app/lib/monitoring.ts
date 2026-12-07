import { getAsset } from "./assets";
import { APP_TODAY, formatDate } from "./dates";
import { round } from "./numbers";
import type { MonitoringRecord, RegisteredAsset } from "./types";

/** Standard units (data dictionary): coupon weight in g, injection in L and L/day. */
export const WEIGHT_UNITS = { g: 1, mg: 0.001 } as const;
export const RATE_UNITS = { "L/day": 1, "L/h": 24, "gal/day": 3.78541 } as const;
export type WeightUnit = keyof typeof WEIGHT_UNITS;
export type RateUnit = keyof typeof RATE_UNITS;

export type FormValues = {
  workflow: "Corrosion Inhibitor Injection" | "Corrosion Coupon Reading" | "Water sampling" | "Cathodic Potential Reading" | "Close Interval Potential Reading" | "Transformer Rectifier Reading";
  assetId: string; date: string; couponId: string; weightUnit: WeightUnit;
  initial: string; retrieved: string; exposureDays: string; inhibitor: string;
  injectedL: string; rateValue: string; rateUnit: RateUnit; notes: string;
  samplingPoint: string; ph: string; chloride: string; iron: string;
  scope: string; referenceElectrode: string; potentialMv: string; chainageM: string;
  outputVoltage: string; outputCurrent: string;
};

export const emptyForm = (assetId = ""): FormValues => ({
  workflow: "Corrosion Coupon Reading", assetId, date: APP_TODAY, couponId: "", weightUnit: "g", initial: "", retrieved: "",
  exposureDays: "", inhibitor: "", injectedL: "", rateValue: "", rateUnit: "L/day", notes: "",
  samplingPoint: "", ph: "", chloride: "", iron: "", scope: "Process Plant", referenceElectrode: "", potentialMv: "", chainageM: "", outputVoltage: "", outputCurrent: "",
});

export function parseNumber(text: string): number {
  const t = text.trim().replace(",", ".");
  return t === "" || !/^-?\d*\.?\d+$/.test(t) ? NaN : Number(t);
}

export const weightLossMg = (r: MonitoringRecord) =>
  r.couponInitialG === null || r.couponFinalG === null ? Number.NaN : (r.couponInitialG - r.couponFinalG) * 1000;
export const lossRateMgPerDay = (r: MonitoringRecord) =>
  r.exposureDays === null || r.exposureDays <= 0 ? Number.NaN : weightLossMg(r) / r.exposureDays;
export type FormErrors = Partial<Record<keyof FormValues, string>>;

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function validate(v: FormValues, existing: MonitoringRecord[], assets: readonly RegisteredAsset[]): FormErrors {
  const e: FormErrors = {};
  if (!v.assetId) e.assetId = "Select an asset from the register.";
  else if (!getAsset(assets, v.assetId)) e.assetId = "Asset ID is not in the asset register.";
  if (!v.date) e.date = "Date is required.";
  else if (!isIsoDate(v.date)) e.date = "Enter a valid date.";
  else if (v.date > APP_TODAY) e.date = `Date cannot be after today (${formatDate(APP_TODAY)}).`;
  const scopeAsset = getAsset(assets, v.assetId);
  if (v.workflow === "Close Interval Potential Reading" && scopeAsset && scopeAsset.department !== "Pipeline") e.assetId = "Close Interval Potential Reading requires a Pipeline asset.";
  if (["Cathodic Potential Reading", "Transformer Rectifier Reading"].includes(v.workflow) && scopeAsset && scopeAsset.department !== "Surface Facility") e.assetId = "This reading requires a Surface Facility asset.";
  if (v.workflow === "Corrosion Coupon Reading") {
  const coupon = v.couponId.trim();
  if (!coupon) e.couponId = "Coupon ID is required.";
  else if (coupon.length > 30) e.couponId = "Coupon ID is too long (max 30 characters).";
  const f = WEIGHT_UNITS[v.weightUnit], initial = parseNumber(v.initial) * f, retrieved = parseNumber(v.retrieved) * f;
  if (Number.isNaN(initial)) e.initial = "Enter the initial weight as a number.";
  else if (initial <= 0) e.initial = "Initial weight must be greater than 0.";
  else if (initial > 1_000_000) e.initial = "Initial weight exceeds the supported range.";
  if (Number.isNaN(retrieved)) e.retrieved = "Enter the retrieved weight as a number.";
  else if (retrieved < 0) e.retrieved = "Retrieved weight cannot be negative.";
  else if (!Number.isNaN(initial) && retrieved > initial) e.retrieved = "Retrieved weight cannot exceed the initial weight. Check the value and unit.";
  const days = parseNumber(v.exposureDays);
  if (Number.isNaN(days) || !Number.isInteger(days)) e.exposureDays = "Enter whole days.";
  else if (days < 1 || days > 365) e.exposureDays = "Exposure must be between 1 and 365 days.";
  if (v.assetId && v.date && coupon && existing.some(r =>
    r.workflow === v.workflow && r.assetId === v.assetId && r.date === v.date && (r.couponId ?? "").toLowerCase() === coupon.toLowerCase()
  )) e.couponId = "A record for this asset, date and coupon already exists.";
  }
  if (v.workflow === "Corrosion Inhibitor Injection") {
    const injected = parseNumber(v.injectedL), rate = parseNumber(v.rateValue);
    if (!Number.isFinite(injected) || injected < 0) e.injectedL = "Enter a non-negative injected volume.";
    if (!Number.isFinite(rate) || rate < 0) e.rateValue = "Enter a non-negative injection rate.";
  }
  const numberError = (value: string, name: string, min = -Infinity, max = Infinity) => {
    if (!value.trim()) return undefined;
    const n = parseNumber(value);
    if (!Number.isFinite(n) || n < min || n > max) return `${name} must be a valid number between ${min} and ${max}.`;
    return undefined;
  };
  const setNumberError = (key: keyof FormValues, value: string, name: string, min = -Infinity, max = Infinity) => {
    const error = numberError(value, name, min, max);
    if (error) e[key] = error;
  };
  if (v.workflow === "Water sampling") {
    if (!v.samplingPoint.trim()) e.samplingPoint = "Sampling point is required.";
    setNumberError("ph", v.ph, "pH", 0, 14);
    setNumberError("chloride", v.chloride, "Chloride", 0);
    setNumberError("iron", v.iron, "Dissolved iron", 0);
  }
  if (v.workflow === "Cathodic Potential Reading") {
    if (!v.referenceElectrode.trim()) e.referenceElectrode = "Reference electrode is required.";
    if (!v.potentialMv.trim()) e.potentialMv = "Potential is required.";
    else setNumberError("potentialMv", v.potentialMv, "Potential");
    if (!["Process Plant", "Structure"].includes(v.scope)) e.scope = "Choose Process Plant or Structure.";
  }
  if (v.workflow === "Close Interval Potential Reading") {
    if (!v.referenceElectrode.trim()) e.referenceElectrode = "Reference electrode is required.";
    setNumberError("chainageM", v.chainageM, "Chainage", 0);
    if (!v.chainageM.trim()) e.chainageM = "Pipeline chainage is required.";
    if (!v.potentialMv.trim()) e.potentialMv = "Potential is required.";
    else setNumberError("potentialMv", v.potentialMv, "Potential");
  }
  if (v.workflow === "Transformer Rectifier Reading") {
    if (!v.outputVoltage.trim()) e.outputVoltage = "Output voltage is required.";
    else setNumberError("outputVoltage", v.outputVoltage, "Output voltage", 0);
    if (!v.outputCurrent.trim()) e.outputCurrent = "Output current is required.";
    else setNumberError("outputCurrent", v.outputCurrent, "Output current", 0);
    if (v.scope !== "Process Plant") e.scope = "Transformer rectifier readings are for Process Plant.";
  }
  return e;
}

export function buildRecord(v: FormValues): MonitoringRecord {
  const f = WEIGHT_UNITS[v.weightUnit];
  const coupon = v.workflow === "Corrosion Coupon Reading";
  const injection = v.workflow === "Corrosion Inhibitor Injection";
  const nullable = (value: string) => value.trim() === "" ? null : parseNumber(value);
  return {
    id: "", workflow: v.workflow,
    assetId: v.assetId, date: v.date, couponId: coupon ? v.couponId.trim().toUpperCase() : "",
    couponInitialG: coupon ? round(parseNumber(v.initial) * f, 4) : 0,
    couponFinalG: coupon ? round(parseNumber(v.retrieved) * f, 4) : 0,
    exposureDays: coupon ? parseNumber(v.exposureDays) : 1,
    inhibitor: injection ? v.inhibitor.trim() : "",
    injectedL: injection ? round(parseNumber(v.injectedL), 2) : 0,
    injectionRateLpd: injection ? round(parseNumber(v.rateValue) * RATE_UNITS[v.rateUnit], 2) : 0,
    notes: v.notes.trim(), source: "Form",
    samplingPoint: v.samplingPoint.trim() || null, ph: nullable(v.ph),
    chlorideMgL: nullable(v.chloride), dissolvedIronMgL: nullable(v.iron),
    scope: v.scope || null, referenceElectrode: v.referenceElectrode.trim() || null,
    potentialMv: nullable(v.potentialMv), chainageM: nullable(v.chainageM),
    outputVoltageV: nullable(v.outputVoltage), outputCurrentA: nullable(v.outputCurrent),
  };
}
