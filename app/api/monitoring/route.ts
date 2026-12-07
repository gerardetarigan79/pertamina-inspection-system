import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "../../lib/auth";
import { getSql } from "../../lib/db";
import { todayInJakarta } from "../../lib/dates";

export const dynamic = "force-dynamic";
const DEPARTMENTS = ["Pipeline", "Surface Facility"] as const;

export async function GET(request: NextRequest) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;
  try {
    const department = request.nextUrl.searchParams.get("department");
    if (department && !DEPARTMENTS.includes(department as (typeof DEPARTMENTS)[number])) {
      return NextResponse.json({ success: false, message: "Invalid department filter." }, { status: 400 });
    }

    const sql = getSql();
    const rows = await sql`
      SELECT m.id::text AS id, m.asset_id AS "assetId",
             to_char(m.reading_date, 'YYYY-MM-DD') AS date, m.workflow_type AS workflow, m.coupon_id AS "couponId",
             m.coupon_initial_g AS "couponInitialG", m.coupon_final_g AS "couponFinalG",
             m.exposure_days AS "exposureDays", m.inhibitor, m.injected_l AS "injectedL",
             m.injection_rate_lpd AS "injectionRateLpd", m.notes,
             m.sampling_point AS "samplingPoint", m.ph,
             m.chloride_mg_l AS "chlorideMgL", m.dissolved_iron_mg_l AS "dissolvedIronMgL",
             m.reading_scope AS scope, m.reference_electrode AS "referenceElectrode",
             m.potential_mv AS "potentialMv", m.chainage_m AS "chainageM",
             m.output_voltage_v AS "outputVoltageV", m.output_current_a AS "outputCurrentA",
             m.source_system AS source
      FROM corrosion_monitoring m
      JOIN assets a ON a.asset_id = m.asset_id
      WHERE (${department}::text IS NULL OR a.department = ${department})
      ORDER BY m.reading_date DESC, m.asset_id, m.coupon_id
    `;
    return NextResponse.json({ success: true, count: rows.length, records: rows });
  } catch (error) {
    console.error("Failed to retrieve corrosion monitoring records:", error);
    return NextResponse.json({ success: false, message: "Failed to retrieve corrosion monitoring records." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authorization = await requirePermission(request, "write_monitoring");
  if (!authorization.authorized) return authorization.response;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: "Monitoring payload must be an object." }, { status: 400 });
    }

    const payload = body as Record<string, unknown>;
    const assetId = typeof payload.assetId === "string" ? payload.assetId.trim() : "";
    const date = typeof payload.date === "string" ? payload.date : "";
    const workflow = typeof payload.workflow === "string" ? payload.workflow : "Corrosion Coupon Reading";
    const workflows = ["Corrosion Inhibitor Injection", "Corrosion Coupon Reading", "Water sampling", "Cathodic Potential Reading", "Close Interval Potential Reading", "Transformer Rectifier Reading"];
    if (!workflows.includes(workflow)) return NextResponse.json({ success: false, message: "Invalid corrosion workflow." }, { status: 400 });
    const couponId = typeof payload.couponId === "string" ? payload.couponId.trim().toUpperCase() : "";
    const inhibitor = typeof payload.inhibitor === "string" ? payload.inhibitor.trim() : "";
    const notes = typeof payload.notes === "string" ? payload.notes.trim() : "";

    const needsCoupon = workflow === "Corrosion Coupon Reading";
    const needsInjection = workflow === "Corrosion Inhibitor Injection";
    if (!assetId || !date ||
      (needsCoupon && (!couponId || payload.couponInitialG == null || payload.couponFinalG == null || payload.exposureDays == null)) ||
      (needsInjection && (payload.injectedL == null || payload.injectionRateLpd == null)) ||
      (workflow === "Water sampling" && !(typeof payload.samplingPoint === "string" && payload.samplingPoint.trim())) ||
      (workflow === "Cathodic Potential Reading" && (payload.potentialMv == null || !payload.referenceElectrode)) ||
      (workflow === "Close Interval Potential Reading" && (payload.potentialMv == null || payload.chainageM == null || !payload.referenceElectrode)) ||
      (workflow === "Transformer Rectifier Reading" && (payload.outputVoltageV == null || payload.outputCurrentA == null))) {
      return NextResponse.json({ success: false, message: "Complete all required fields for the selected workflow." }, { status: 400 });
    }

    const initial = needsCoupon ? Number(payload.couponInitialG) : 0;
    const retrieved = needsCoupon ? Number(payload.couponFinalG) : 0;
    const days = needsCoupon ? Number(payload.exposureDays) : 1;
    const injected = needsInjection ? Number(payload.injectedL) : 0;
    const rate = needsInjection ? Number(payload.injectionRateLpd) : 0;
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) &&
      new Date(date + "T00:00:00.000Z").toISOString().slice(0, 10) === date;

    if (assetId.length > 100) return NextResponse.json({ success: false, message: "Asset ID is too long." }, { status: 400 });
    if (!validDate) return NextResponse.json({ success: false, message: "Enter a valid reading date (YYYY-MM-DD)." }, { status: 400 });
    if (date > todayInJakarta()) return NextResponse.json({ success: false, message: "Reading date cannot be in the future." }, { status: 400 });
    if (needsCoupon && (couponId.length < 1 || couponId.length > 30)) return NextResponse.json({ success: false, message: "Coupon ID must contain 1–30 characters." }, { status: 400 });
    if (needsInjection && inhibitor.length > 60) return NextResponse.json({ success: false, message: "Inhibitor name is too long." }, { status: 400 });
    if (notes.length > 200) return NextResponse.json({ success: false, message: "Notes exceed the allowed length." }, { status: 400 });
    if (![initial, retrieved, days, injected, rate].every(Number.isFinite)) return NextResponse.json({ success: false, message: "Numeric fields must contain valid numbers." }, { status: 400 });
    if (needsCoupon && (initial <= 0 || retrieved < 0 || retrieved > initial || !Number.isInteger(days) || days < 1 || days > 365)) return NextResponse.json({ success: false, message: "Coupon weights and exposure duration are invalid." }, { status: 400 });
    if (needsInjection && (injected < 0 || rate < 0 || injected > 10000000 || rate > 10000000)) return NextResponse.json({ success: false, message: "Injection volume and rate must be non-negative and within range." }, { status: 400 });

    const optionalMeasurements = ["ph", "chlorideMgL", "dissolvedIronMgL", "potentialMv", "chainageM", "outputVoltageV", "outputCurrentA"] as const;
    const measurements = Object.fromEntries(optionalMeasurements.map(key => [key, payload[key] == null || payload[key] === "" ? null : Number(payload[key])]));
    if (Object.values(measurements).some(value => value !== null && !Number.isFinite(value))) return NextResponse.json({ success: false, message: "Measurements must contain valid numbers." }, { status: 400 });
    if (workflow === "Water sampling" && String(payload.samplingPoint ?? "").trim().length > 100) return NextResponse.json({ success: false, message: "Sampling point is too long." }, { status: 400 });
    if (["Cathodic Potential Reading", "Close Interval Potential Reading"].includes(workflow) && String(payload.referenceElectrode ?? "").trim().length > 60) return NextResponse.json({ success: false, message: "Reference electrode is too long." }, { status: 400 });
    if (measurements.ph !== null && (measurements.ph < 0 || measurements.ph > 14)) return NextResponse.json({ success: false, message: "pH must be between 0 and 14." }, { status: 400 });
    if (["chlorideMgL", "dissolvedIronMgL", "chainageM", "outputVoltageV", "outputCurrentA"].some(key => measurements[key as keyof typeof measurements] !== null && measurements[key as keyof typeof measurements]! < 0)) return NextResponse.json({ success: false, message: "Concentration, chainage, voltage and current must be non-negative." }, { status: 400 });
    if ((workflow === "Cathodic Potential Reading" && !["Process Plant", "Structure"].includes(String(payload.scope))) ||
        (workflow === "Transformer Rectifier Reading" && payload.scope !== "Process Plant")) return NextResponse.json({ success: false, message: "The selected workflow has an invalid reading scope." }, { status: 400 });
    if (workflow === "Close Interval Potential Reading" && measurements.chainageM === null) return NextResponse.json({ success: false, message: "Pipeline chainage is required." }, { status: 400 });
    if (["Cathodic Potential Reading", "Close Interval Potential Reading"].includes(workflow) && !String(payload.referenceElectrode ?? "").trim()) return NextResponse.json({ success: false, message: "Reference electrode is required." }, { status: 400 });

    const requiredDepartment = workflow === "Close Interval Potential Reading"
      ? "Pipeline"
      : ["Cathodic Potential Reading", "Transformer Rectifier Reading"].includes(workflow)
        ? "Surface Facility"
        : null;
    const sql = getSql();
    const rows = await sql`
      INSERT INTO corrosion_monitoring
        (asset_id, reading_date, workflow_type, coupon_id, coupon_initial_g, coupon_final_g,
         exposure_days, inhibitor, injected_l, injection_rate_lpd, notes, source_system,
         sampling_point, ph, chloride_mg_l, dissolved_iron_mg_l, reading_scope,
         reference_electrode, potential_mv, chainage_m, output_voltage_v, output_current_a)
      SELECT a.asset_id, ${date}::date, ${workflow}, ${needsCoupon ? couponId : null},
             ${needsCoupon ? initial : null}, ${needsCoupon ? retrieved : null}, ${needsCoupon ? days : null},
             ${needsInjection ? inhibitor : ""}, ${needsInjection ? injected : null}, ${needsInjection ? rate : null}, ${notes}, 'Form',
             ${payload.samplingPoint ?? null}, ${measurements.ph}, ${measurements.chlorideMgL}, ${measurements.dissolvedIronMgL},
             ${payload.scope ?? null}, ${payload.referenceElectrode ?? null}, ${measurements.potentialMv}, ${measurements.chainageM},
             ${measurements.outputVoltageV}, ${measurements.outputCurrentA}
      FROM assets a
      WHERE a.asset_id = ${assetId}
        AND (${requiredDepartment}::text IS NULL OR a.department = ${requiredDepartment})
      RETURNING id::text AS id
    `;
    if (!rows.length) {
      const message = requiredDepartment
        ? `Selected workflow requires an asset in the ${requiredDepartment} department.`
        : "Asset ID was not found in the asset register.";
      return NextResponse.json({ success: false, message }, { status: 400 });
    }
    return NextResponse.json({ success: true, id: rows[0].id }, { status: 201 });
  } catch (error) {
    console.error("Failed to save corrosion monitoring record:", error);
    const detail = error instanceof Error ? error.message : "";
    const duplicate = detail.includes("corrosion_monitoring_asset_date_coupon_key");
    return NextResponse.json({ success: false, message: duplicate ? "A reading already exists for this asset, date and coupon." : "Failed to save monitoring record. Check the database connection and schema." }, { status: duplicate ? 409 : 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authorization = await requirePermission(request, "write_monitoring");
  if (!authorization.authorized) return authorization.response;
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (!id || !/^\d+$/.test(id)) return NextResponse.json({ success: false, message: "A valid record ID is required." }, { status: 400 });
    const sql = getSql();
    // Never allow this operational form to delete records labelled as samples.
    const rows = await sql`DELETE FROM corrosion_monitoring WHERE id = ${id}::bigint AND is_sample = FALSE RETURNING id`;
    if (!rows.length) return NextResponse.json({ success: false, message: "Operational monitoring record was not found." }, { status: 404 });
    return NextResponse.json({ success: true, deleted: true });
  } catch (error) {
    console.error("Failed to delete corrosion monitoring record:", error);
    return NextResponse.json({ success: false, message: "Failed to delete monitoring record." }, { status: 500 });
  }
}
