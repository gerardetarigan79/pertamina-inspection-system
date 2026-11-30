import { NextResponse } from "next/server";
import { requirePermission } from "../../../../lib/auth";
import { getSql } from "../../../../lib/db";
import { isMissingAuditSchema } from "../../../../lib/audit-errors";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;

  const { assetId } = await context.params;
  if (!assetId || assetId.length > 100) {
    return NextResponse.json({ success: false, message: "Invalid asset ID." }, { status: 400 });
  }

  try {
    const sql = getSql();
    const assets = await sql`
      SELECT asset_uid::text AS "assetUid"
      FROM assets
      WHERE asset_id = ${assetId}
      LIMIT 1
    `;
    if (!assets.length) {
      return NextResponse.json({ success: false, message: "Asset was not found." }, { status: 404 });
    }

    const history = await sql`
      SELECT h.id::text AS id,
             h.change_type AS "changeType",
             h.reason,
             h.old_values AS "oldValues",
             h.new_values AS "newValues",
             h.changed_at AS "changedAt",
             u.name AS "changedByName",
             u.email AS "changedByEmail"
      FROM data_change_history h
      JOIN users u ON u.id = h.changed_by
      WHERE h.entity_type = 'asset'
        AND h.entity_id = ${assets[0].assetUid}
      ORDER BY h.changed_at DESC, h.id DESC
      LIMIT 100
    `;

    return NextResponse.json({
      success: true,
      count: history.length,
      history,
    });
  } catch (error) {
    console.error("Failed to retrieve asset change history:", error);
    if (isMissingAuditSchema(error)) {
      return NextResponse.json({
        success: false,
        message: "Unable to load change history. Ask the database owner to apply migration 006_data_change_history.sql.",
      }, { status: 409 });
    }
    return NextResponse.json({
      success: false,
      message: "Unable to load change history because of a database error. Check the database connection and server logs.",
    }, { status: 500 });
  }
}
