import { NextRequest, NextResponse } from "next/server";
import { getSql } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT p.id::text AS id, p.asset_id AS "assetId",
             to_char(p.inspection_date, 'YYYY-MM-DD') AS date,
             p.method, p.measured_thickness_mm AS "thicknessMm",
             p.operating_pressure_bar AS "pressureBar", p.inspector,
             p.remarks, p.source_system AS source
      FROM pipeline_inspections p
      JOIN assets a ON a.asset_id = p.asset_id
      ORDER BY p.inspection_date DESC, p.asset_id
    `;
    return NextResponse.json({ success: true, count: rows.length, records: rows });
  } catch (error) {
    console.error("Failed to retrieve pipeline inspections:", error);
    return NextResponse.json({ success: false, message: "Failed to retrieve pipeline inspections." }, { status: 500 });
  }
}
export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body) || !Array.isArray((body as { records?: unknown }).records)) {
      return NextResponse.json({ success: false, message: "No valid inspection records were supplied." }, { status: 400 });
    }
    const records = (body as { records: unknown[] }).records;
    if (records.length > 5000) return NextResponse.json({ success: false, message: "A single import is limited to 5,000 rows." }, { status: 413 });
    const fileName = typeof (body as { fileName?: unknown }).fileName === "string" ? String((body as { fileName: string }).fileName).slice(0, 255) : "Manual/API import";
    const rowCount = Number.isInteger((body as { rowCount?: unknown }).rowCount) ? Number((body as { rowCount: number }).rowCount) : records.length;
    const preflight = Array.isArray((body as { validationErrors?: unknown }).validationErrors) ? (body as { validationErrors: { row?: unknown; message?: unknown }[] }).validationErrors : [];
    if ((!records.length && !preflight.length) || rowCount < records.length || rowCount > 5000 || preflight.length > rowCount - records.length) return NextResponse.json({ success: false, message: "Import row counts are invalid." }, { status: 400 });
    const sql = getSql();
    let imported = 0, failed = preflight.length, duplicates = 0;
    const errors: { row: number; message: string }[] = preflight.filter(item => typeof item.message === "string").map(item => ({ row: Number(item.row) || 0, message: String(item.message).slice(0, 500) }));
    for (const [index, value] of records.entries()) {
      const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
      const assetId = typeof record.assetId === "string" ? record.assetId.trim().toUpperCase() : "";
      const date = typeof record.inspectionDate === "string" ? record.inspectionDate : "";
      const method = typeof record.method === "string" ? record.method.trim().toUpperCase() : "";
      const thickness = Number(record.thicknessMm), pressure = record.pressureBar == null ? null : Number(record.pressureBar);
      const inspector = typeof record.inspector === "string" ? record.inspector.trim() : "";
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) === date;
      const reason = !/^PHM-PL-\d{3}$/.test(assetId) ? "Invalid pipeline asset ID." : !validDate ? "Invalid inspection date." : !["UT", "MFL", "ILI", "RT", "VISUAL"].includes(method) ? "Invalid inspection method." : !Number.isFinite(thickness) || thickness <= 0 || thickness > 100 ? "Thickness must be greater than 0 and at most 100 mm." : pressure !== null && (!Number.isFinite(pressure) || pressure < 0 || pressure > 500) ? "Pressure must be between 0 and 500 bar." : !inspector || inspector.length > 120 ? "Inspector is required and must be at most 120 characters." : "";
      if (reason) { failed++; errors.push({ row: index + 1, message: reason }); continue; }
      const rows = await sql`
        INSERT INTO pipeline_inspections
          (asset_id, inspection_date, method, measured_thickness_mm,
           operating_pressure_bar, inspector, remarks, source_system, is_sample)
        SELECT a.asset_id, ${date}::date, ${method}, ${thickness}, ${pressure},
               ${inspector}, ${String(record.remarks ?? "").slice(0, 2000)}, 'Pipeline CSV', FALSE
        FROM assets a WHERE a.asset_id = ${assetId} AND a.department = 'Pipeline'
        ON CONFLICT (asset_id, inspection_date, method, measured_thickness_mm) DO NOTHING
        RETURNING id
      `;
      if (rows.length) imported++;
      else {
        const exists = await sql`SELECT 1 FROM assets WHERE asset_id = ${assetId} AND department = 'Pipeline'`;
        failed++;
        const duplicate = exists.length > 0;
        if (duplicate) duplicates++;
        errors.push({ row: index + 1, message: duplicate ? "Duplicate inspection (asset, date, method, thickness)." : "Asset ID was not found as a Pipeline asset." });
      }
    }
    let history: { id: string; createdAt: string } | null = null;
    let historyWarning: string | null = null;
    try {
      const saved = await sql`
        INSERT INTO inspection_import_history (file_name, uploaded_by, total_rows, imported_rows, failed_rows, duplicate_rows, errors)
        VALUES (${fileName}, 'Current user unavailable', ${rowCount}, ${imported}, ${failed}, ${duplicates}, ${JSON.stringify(errors)}::jsonb)
        RETURNING id::text AS id, created_at AS "createdAt"
      `;
      history = saved[0] as { id: string; createdAt: string };
    } catch (error) {
      console.error("Inspection rows saved, but import history could not be written:", error);
      historyWarning = "Inspection rows were processed, but audit history was not saved. Apply database migration 004.";
    }
    return NextResponse.json({ success: true, imported, failed, duplicates, errors, history, historyWarning }, { status: 201 });
  } catch (error) {
    console.error("Failed to import pipeline inspections:", error);
    return NextResponse.json({ success: false, message: "Failed to import pipeline inspections." }, { status: 500 });
  }
}

