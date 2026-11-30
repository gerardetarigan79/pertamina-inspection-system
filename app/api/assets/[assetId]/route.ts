import { NextResponse } from "next/server";
import { requirePermission } from "../../../lib/auth";
import { getSql } from "../../../lib/db";
import { parseAssetInput } from "../../../lib/asset-validation";

export const dynamic = "force-dynamic";

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === "23505" ||
    (typeof value.message === "string" && /duplicate key|unique constraint/i.test(value.message));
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

  const input = parseAssetInput(await request.json().catch(() => null));
  if (!input) {
    return NextResponse.json({
      success: false,
      message: "Invalid asset details. Check the required fields, numeric values, date, and category.",
    }, { status: 400 });
  }

  try {
    const sql = getSql();
    const rows = await sql`
      UPDATE assets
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
      WHERE asset_id = ${currentAssetId}
      RETURNING asset_id, asset_name, asset_type, material_type, area, department,
                nominal_thickness, latest_thickness, operating_pressure, condition,
                last_inspection_date, is_sample
    `;

    if (!rows.length) {
      return NextResponse.json({ success: false, message: "Asset was not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, asset: rows[0] });
  } catch (error) {
    console.error("Failed to update asset:", error);
    if (isUniqueViolation(error)) {
      return NextResponse.json({ success: false, message: "That asset ID already exists. Choose a unique asset ID." }, { status: 409 });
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
