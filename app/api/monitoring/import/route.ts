import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "../../../lib/auth";
import { getSql } from "../../../lib/db";
import { validateMonitoringCsv } from "../../../lib/monitoring-import";
import { todayInJakarta } from "../../../lib/dates";

export const dynamic = "force-dynamic";

type ImportRecord = {
  sourceRow?: unknown; assetId?: unknown; date?: unknown; couponId?: unknown; couponInitialG?: unknown;
  couponFinalG?: unknown; exposureDays?: unknown; inhibitor?: unknown;
  injectedL?: unknown; injectionRateLpd?: unknown; notes?: unknown;
};

export async function POST(request: NextRequest) {
  const authorization = await requirePermission(request, "import_data");
  if (!authorization.authorized) return authorization.response;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: "Import payload must be an object." }, { status: 400 });
    }
    const payload = body as Record<string, unknown>;
    const csvText = typeof payload.csvText === "string" ? payload.csvText : null;
    if (csvText === null && !Array.isArray(payload.records)) {
      return NextResponse.json({ success: false, message: "Provide monitoring records or CSV text." }, { status: 400 });
    }
    if (Array.isArray(payload.records) && payload.records.length > 5000) {
      return NextResponse.json({ success: false, message: "Provide at most 5,000 valid monitoring rows." }, { status: 400 });
    }
    let records: unknown[] = Array.isArray(payload.records) ? payload.records : [];
    let rowCount = Number.isInteger(payload.rowCount) ? Number(payload.rowCount) : records.length;
    let validationErrors = Array.isArray(payload.validationErrors) ? payload.validationErrors as { row?: unknown; message?: unknown }[] : [];
    const sql = getSql();
    if (csvText !== null) {
      if (csvText.length > 5_000_000) return NextResponse.json({ success: false, message: "CSV files are limited to 5 MB." }, { status: 413 });
      const assetRows = await sql`SELECT asset_id AS id FROM assets`;
      const parsed = validateMonitoringCsv(csvText, assetRows.map(row => String(row.id)));
      if (parsed.fileErrors.length) return NextResponse.json({ success: false, message: parsed.fileErrors.join(" ") }, { status: 400 });
      records = parsed.rows.filter(row => row.clean).map(row => row.clean!);
      rowCount = parsed.rows.length;
      validationErrors = parsed.rows.filter(row => row.status === "error").map(row => ({ row: row.line, message: row.issues.map(issue => issue.message).join("; ") }));
      if (rowCount > 5000) return NextResponse.json({ success: false, message: "A single import is limited to 5,000 rows." }, { status: 413 });
    }
    if (rowCount > 5000 || rowCount < records.length || validationErrors.length > rowCount - records.length) {
      return NextResponse.json({ success: false, message: "Import row counts are invalid." }, { status: 400 });
    }
    const fileName = typeof payload.fileName === "string" ? payload.fileName.slice(0, 255) : "Corrosion monitoring CSV";
    const uploadedBy = authorization.user.name.slice(0, 120) || authorization.user.email;
    const errors = validationErrors.filter(item => item && typeof item === "object" && typeof item.message === "string")
      .map(item => ({ row: Number(item.row) || 0, message: String(item.message).slice(0, 500) }));
    let imported = 0;
    let failed = validationErrors.length;
    let duplicates = 0;

    for (const [index, value] of records.entries()) {
      const record: ImportRecord = value && typeof value === "object" && !Array.isArray(value) ? value as ImportRecord : {};
      const assetId = typeof record.assetId === "string" ? record.assetId.trim().toUpperCase() : "";
      const date = typeof record.date === "string" ? record.date : "";
      const couponId = typeof record.couponId === "string" ? record.couponId.trim().toUpperCase() : "";
      const initial = Number(record.couponInitialG), final = Number(record.couponFinalG);
      const days = Number(record.exposureDays), injected = Number(record.injectedL), rate = Number(record.injectionRateLpd);
      const inhibitor = typeof record.inhibitor === "string" ? record.inhibitor.trim() : "";
      const notes = typeof record.notes === "string" ? record.notes.trim() : "";
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
      const reason = !assetId || assetId.length > 100 ? "Invalid asset ID." : !validDate ? "Invalid reading date." : date > todayInJakarta() ? "Reading date cannot be in the future." : !couponId || couponId.length > 30 ? "Coupon ID is required and must be at most 30 characters." : ![initial, final, days, injected, rate].every(Number.isFinite) ? "Monitoring values must be numeric." : initial <= 0 || final < 0 || final > initial ? "Coupon weights are invalid." : !Number.isInteger(days) || days < 1 || days > 365 ? "Exposure must be a whole number from 1 to 365." : injected < 0 || injected > 10_000_000 || rate < 0 || rate > 10_000_000 ? "Injection values are outside the supported range." : inhibitor.length > 60 || notes.length > 200 ? "Inhibitor or notes exceed the allowed length." : "";
      if (reason) {
        failed++;
        errors.push({ row: Number(record.sourceRow) || index + 1, message: reason });
        continue;
      }
      const rows = await sql`
        INSERT INTO corrosion_monitoring
          (asset_id, reading_date, workflow_type, coupon_id, coupon_initial_g, coupon_final_g,
           exposure_days, inhibitor, injected_l, injection_rate_lpd, notes, source_system)
        SELECT a.asset_id, ${date}::date, 'Corrosion Coupon Reading', ${couponId}, ${initial}, ${final}, ${days},
               ${inhibitor}, ${injected}, ${rate}, ${notes}, 'CSV import'
        FROM assets a WHERE a.asset_id = ${assetId}
        ON CONFLICT (asset_id, reading_date, coupon_id) DO NOTHING
        RETURNING id
      `;
      if (rows.length) imported++;
      else {
        const asset = await sql`SELECT 1 FROM assets WHERE asset_id = ${assetId}`;
        failed++;
        if (asset.length) duplicates++;
        errors.push({ row: Number(record.sourceRow) || index + 1, message: asset.length ? "Duplicate monitoring reading (asset, date and coupon)." : "Asset ID was not found in the asset register." });
      }
    }

    let historyId: string | null = null;
    let historyWarning: string | null = null;
    try {
      const history = await sql`
        INSERT INTO inspection_import_history
          (file_name, uploaded_by, total_rows, imported_rows, failed_rows, duplicate_rows, errors, data_type)
        VALUES (${fileName}, ${uploadedBy}, ${rowCount}, ${imported}, ${failed}, ${duplicates}, ${JSON.stringify(errors)}::jsonb, 'Corrosion monitoring')
        RETURNING id::text AS id
      `;
      historyId = history[0]?.id ?? null;
    } catch (cause) {
      console.error("Monitoring rows saved, but import history could not be written:", cause);
      historyWarning = "Monitoring rows were processed, but audit history was not saved. Apply migrations 010 and 011.";
    }
    return NextResponse.json({ success: true, imported, failed, duplicates, errors, historyId, historyWarning }, { status: 201 });
  } catch (error) {
    console.error("Failed to import corrosion monitoring CSV:", error);
    return NextResponse.json({ success: false, message: "Failed to import monitoring rows. Check database migrations 010 and 011 and the Neon connection." }, { status: 500 });
  }
}
