import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "../../lib/auth";
import { getSql } from "../../lib/db";
import { parseAssetChangeInput } from "../../lib/asset-validation";

export const dynamic = "force-dynamic";

const DEPARTMENTS = ["Pipeline", "Surface Facility"] as const;

function isMissingAuditSchema(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === "42P01" || value.code === "42703" ||
    (typeof value.message === "string" && /data_change_history|asset_uid/i.test(value.message));
}


export async function GET(request: NextRequest) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;
  try {
    const sql = getSql();
    const department = request.nextUrl.searchParams.get("department");

    if (department && !DEPARTMENTS.includes(department as (typeof DEPARTMENTS)[number])) {
      return NextResponse.json(
        { success: false, message: "Invalid department filter." },
        { status: 400 },
      );
    }

    const assets = department
      ? await sql`
          SELECT
            asset_id,
            asset_name,
            asset_type,
            to_jsonb(a)->>'material_type' AS material_type,
            area,
            department,
            nominal_thickness,
            latest_thickness,
            operating_pressure,
            condition,
            last_inspection_date,
            is_sample
          FROM assets a
          WHERE department = ${department}
          ORDER BY asset_id
        `
      : await sql`
          SELECT
            asset_id,
            asset_name,
            asset_type,
            to_jsonb(a)->>'material_type' AS material_type,
            area,
            department,
            nominal_thickness,
            latest_thickness,
            operating_pressure,
            condition,
            last_inspection_date,
            is_sample
          FROM assets a
          ORDER BY asset_id
        `;

    return NextResponse.json({
      success: true,
      count: assets.length,
      data: assets,
    });
  } catch (error) {
    console.error("Failed to retrieve assets:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to retrieve assets",
      },
      { status: 500 },
    );
  }
}


export async function POST(request: Request) {
  const authorization = await requirePermission(request, "manage_assets");
  if (!authorization.authorized) return authorization.response;

  const change = parseAssetChangeInput(await request.json().catch(() => null));
  if (!change) {
    return NextResponse.json({ success: false, message: "Provide valid asset details and a correction reason of at least 10 characters." }, { status: 400 });
  }
  const { asset, reason } = change;

  try {
    const sql = getSql();
    const rows = await sql`
      WITH inserted AS (
        INSERT INTO assets (
          asset_id, asset_name, asset_type, area, department, material_type,
          nominal_thickness, latest_thickness, operating_pressure, condition,
          last_inspection_date, is_sample
        ) VALUES (
          ${asset.assetId}, ${asset.assetName}, ${asset.assetType}, ${asset.area},
          ${asset.department}, ${asset.materialType}, ${asset.nominalThickness},
          ${asset.latestThickness}, ${asset.operatingPressure}, ${asset.condition},
          ${asset.lastInspectionDate}::date, FALSE
        )
        ON CONFLICT (asset_id) DO NOTHING
        RETURNING *
      ),
      history AS (
        INSERT INTO data_change_history (
          entity_type, entity_id, change_type, reason, old_values, new_values, changed_by
        )
        SELECT 'asset', inserted.asset_uid::text, 'create', ${reason},
               NULL, to_jsonb(inserted), ${authorization.user.id}::uuid
        FROM inserted
        RETURNING id
      )
      SELECT to_jsonb(inserted) AS asset
      FROM inserted CROSS JOIN history
    `;
    if (!rows.length) {
      return NextResponse.json({ success: false, message: "That asset ID already exists. Choose a unique asset ID." }, { status: 409 });
    }
    return NextResponse.json({ success: true, asset: rows[0].asset }, { status: 201 });
  } catch (error) {
    console.error("Failed to create asset:", error);
    if (isMissingAuditSchema(error)) return NextResponse.json({ success: false, message: "Apply database migration 006_data_change_history.sql before creating assets." }, { status: 409 });
    return NextResponse.json({ success: false, message: "Failed to create asset and record its history." }, { status: 500 });
  }
}
