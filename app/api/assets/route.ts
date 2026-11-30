import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "../../lib/auth";
import { getSql } from "../../lib/db";
import { parseAssetInput } from "../../lib/asset-validation";

export const dynamic = "force-dynamic";

const DEPARTMENTS = ["Pipeline", "Surface Facility"] as const;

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
      INSERT INTO assets (
        asset_id, asset_name, asset_type, area, department, material_type,
        nominal_thickness, latest_thickness, operating_pressure, condition,
        last_inspection_date, is_sample
      ) VALUES (
        ${input.assetId}, ${input.assetName}, ${input.assetType}, ${input.area},
        ${input.department}, ${input.materialType}, ${input.nominalThickness},
        ${input.latestThickness}, ${input.operatingPressure}, ${input.condition},
        ${input.lastInspectionDate}::date, FALSE
      )
      ON CONFLICT (asset_id) DO NOTHING
      RETURNING asset_id, asset_name, asset_type, material_type, area, department,
                nominal_thickness, latest_thickness, operating_pressure, condition,
                last_inspection_date, is_sample
    `;
    if (!rows.length) {
      return NextResponse.json({
        success: false,
        message: "That asset ID already exists. Choose a unique asset ID.",
      }, { status: 409 });
    }
    return NextResponse.json({ success: true, asset: rows[0] }, { status: 201 });
  } catch (error) {
    console.error("Failed to create asset:", error);
    return NextResponse.json({ success: false, message: "Failed to create asset. Check the database connection and schema." }, { status: 500 });
  }
}
