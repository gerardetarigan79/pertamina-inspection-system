import { NextResponse } from "next/server";
import { requirePermission } from "../../../lib/auth";
import { getSql } from "../../../lib/db";
import { parseAssetChangeInput } from "../../../lib/asset-validation";

export const dynamic = "force-dynamic";

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === "23505" ||
    (typeof value.message === "string" && /duplicate key|unique constraint/i.test(value.message));
}

function isMissingAuditSchema(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === "42P01" || value.code === "42703" ||
    (typeof value.message === "string" && /data_change_history|asset_uid/i.test(value.message));
}
function hasForeignKeyViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { code?: unknown }).code === "23503";
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const authorization = await requirePermission(request, "manage_assets");
  if (!authorization.authorized) return authorization.response;

  const params = await context.params;
  const currentAssetId = params.assetId;
  if (!currentAssetId || currentAssetId.length > 100) {
    return NextResponse.json({ success: false, message: "Invalid current asset ID." }, { status: 400 });
  }

  const change = parseAssetChangeInput(await request.json().catch(() => null));
  if (!change) {
    return NextResponse.json({
      success: false,
      message: "Provide valid asset details and a correction reason of at least 10 characters.",
    }, { status: 400 });
  }

  const { asset: input, reason } = change;

  try {
    const sql = getSql();
    const rows = await sql`
      WITH previous AS MATERIALIZED (
        SELECT * FROM assets WHERE asset_id = ${currentAssetId} FOR UPDATE
      ), updated AS (
        UPDATE assets AS a
        SET asset_id = ${input.assetId},
            asset_name = ${input.assetName},
            asset_type = ${input.assetType},
            area = ${input.area},
            department = ${input.department},
            material_type = ${input.materialType},
            nominal_thickness = ${input.nominalThickness},
            latest_thickness = ${input.latestThickness},
            operating_pressure = ${input.operatingPressure},
            condition = ${input.condition},
            last_inspection_date = ${input.lastInspectionDate}::date
        FROM previous
        WHERE a.asset_id = previous.asset_id
        RETURNING a.*
      ), history AS (
        INSERT INTO data_change_history (
          entity_type, entity_id, change_type, reason, old_values, new_values, changed_by
        )
        SELECT 'asset', previous.asset_uid::text, 'update', ${reason},
               to_jsonb(previous), to_jsonb(updated), ${authorization.user.id}::uuid
        FROM previous CROSS JOIN updated
        WHERE to_jsonb(previous) IS DISTINCT FROM to_jsonb(updated)
        RETURNING id
      )
      SELECT to_jsonb(updated) AS asset,
             (SELECT COUNT(*)::int FROM history) AS "historyEvents"
      FROM updated
    `;

    if (!rows.length) {
      return NextResponse.json({ success: false, message: "Asset was not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, asset: rows[0].asset, historyEvents: rows[0].historyEvents });
  } catch (error) {
    console.error("Failed to update asset:", error);
    if (isUniqueViolation(error)) {
      return NextResponse.json({ success: false, message: "That asset ID already exists. Choose a unique asset ID." }, { status: 409 });
    }
    if (isMissingAuditSchema(error)) {
      return NextResponse.json({ success: false, message: "Apply database migration 006_data_change_history.sql before correcting assets." }, { status: 409 });
    }
    if (hasForeignKeyViolation(error)) {
      return NextResponse.json({
        success: false,
        message: "The database is missing the asset ID cascade migration. Ask the database owner to apply 005_asset_management.sql before changing an asset ID.",
      }, { status: 409 });
    }
    return NextResponse.json({ success: false, message: "Failed to update asset. Check the database connection and schema." }, { status: 500 });
  }
}
