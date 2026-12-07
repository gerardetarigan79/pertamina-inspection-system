import test from "node:test";
import assert from "node:assert/strict";
import { buildRecord, emptyForm, validate } from "../app/lib/monitoring.ts";
import { normalizeMonitoring, normalizeProduction } from "../app/lib/normalize.ts";

const pipeline = { id: "PL-001", name: "Pipeline 1", area: "A", department: "Pipeline", type: "Pipeline" };
const surface = { id: "SF-001", name: "Plant 1", area: "A", department: "Surface Facility", type: "Surface Facility" };

test("buildRecord preserves selected corrosion workflow and maps coupon values", () => {
  const form = { ...emptyForm(pipeline.id), workflow: "Corrosion Coupon Reading", couponId: "cc-1", initial: "10", retrieved: "9.5", exposureDays: "10" };
  const record = buildRecord(form);
  assert.equal(record.workflow, "Corrosion Coupon Reading");
  assert.equal(record.couponId, "CC-1");
  assert.equal(record.couponInitialG, 10);
  assert.equal(record.couponFinalG, 9.5);
});

test("buildRecord maps water sampling fields without inventing coupon values", () => {
  const form = { ...emptyForm(surface.id), workflow: "Water sampling", samplingPoint: "WT-1", ph: "7.2", chloride: "100", iron: "0.4" };
  const record = buildRecord(form);
  assert.equal(record.workflow, "Water sampling");
  assert.equal(record.samplingPoint, "WT-1");
  assert.equal(record.ph, 7.2);
  assert.equal(record.chlorideMgL, 100);
  assert.equal(record.couponId, "");
});

test("validates CIPS as Pipeline-only and requires chainage/reference electrode", () => {
  const form = { ...emptyForm(surface.id), workflow: "Close Interval Potential Reading", chainageM: "12.5", potentialMv: "-850", referenceElectrode: "Cu/CuSO4" };
  const errors = validate(form, [], [surface, pipeline]);
  assert.match(errors.assetId ?? "", /Pipeline/);
  const correct = validate({ ...form, assetId: pipeline.id }, [], [surface, pipeline]);
  assert.equal(correct.assetId, undefined);
  assert.equal(correct.chainageM, undefined);
  assert.equal(correct.referenceElectrode, undefined);
});

test("validates transformer rectifier scope and readings", () => {
  const form = { ...emptyForm(surface.id), workflow: "Transformer Rectifier Reading", scope: "Process Plant", outputVoltage: "12", outputCurrent: "5" };
  const errors = validate(form, [], [surface, pipeline]);
  assert.equal(errors.outputVoltage, undefined);
  assert.equal(errors.outputCurrent, undefined);
  assert.equal(errors.assetId, undefined);
});

test("normalizes missing CO2 as NULL and numeric CO2 as a number", () => {
  const base = { assetId: "A", date: "2026-12-01", pressure: "1", temperature: "2", gas: "3", water: "4", oil: "5", source: "test" };
  assert.equal(normalizeProduction(base).co2Content, null);
  assert.equal(normalizeProduction({ ...base, co2Content: "1.25" }).co2Content, 1.25);
});

test("normalizes nullable measurements and workflow type", () => {
  const record = normalizeMonitoring({
    id: "1", workflow: "Water sampling", assetId: "SF-001", date: "2026-12-01", couponId: null,
    couponInitialG: null, couponFinalG: null, exposureDays: null, inhibitor: "", injectedL: null,
    injectionRateLpd: null, notes: "", source: "Form", ph: "7.2", chlorideMgL: null,
    dissolvedIronMgL: "0.4", potentialMv: null,
  });
  assert.equal(record.workflow, "Water sampling");
  assert.equal(record.ph, 7.2);
  assert.equal(record.chlorideMgL, null);
  assert.equal(record.dissolvedIronMgL, 0.4);
});
