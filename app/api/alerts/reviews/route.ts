import { NextRequest, NextResponse } from "next/server";
import { parseAlertReviewInput } from "../../../lib/alert-review-validation";
import { requirePermission } from "../../../lib/auth";
import { getSql } from "../../../lib/db";

export const dynamic = "force-dynamic";

const STORAGE_MISSING = "Alert review storage is not available. Run database migration 009_alert_reviews.sql.";
const isMissingTable = (error: unknown) => typeof error === "object" && error !== null && (error as { code?: string }).code === "42P01";

export async function GET(request: NextRequest) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT alert_key AS "alertKey", status, review_note AS note, reviewer_name AS reviewer,
             to_char(reviewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "reviewedAt"
      FROM alert_reviews
      ORDER BY reviewed_at DESC
    `;
    return NextResponse.json({ success: true, count: rows.length, reviews: rows });
  } catch (error) {
    if (isMissingTable(error)) return NextResponse.json({ success: false, message: STORAGE_MISSING }, { status: 503 });
    console.error("Failed to retrieve alert reviews:", error);
    return NextResponse.json({ success: false, message: "Failed to retrieve alert reviews." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authorization = await requirePermission(request, "review_alerts");
  if (!authorization.authorized) return authorization.response;
  try {
    let body: unknown;
    try { body = await request.json(); } catch { return NextResponse.json({ success: false, message: "Request body must be valid JSON." }, { status: 400 }); }
    const parsed = parseAlertReviewInput(body);
    if (!parsed.ok) return NextResponse.json({ success: false, message: parsed.message }, { status: 400 });
    const review = parsed.value;

    const sql = getSql();
    // The alert must correspond to a real inspection of a registered asset.
    const exists = await sql`
      SELECT 1 FROM (
        SELECT asset_id, inspection_date FROM inspection_records
        UNION ALL
        SELECT asset_id, inspection_date FROM pipeline_inspections
      ) i
      WHERE i.asset_id = ${review.assetId} AND i.inspection_date = ${review.inspectionDate}::date
      LIMIT 1
    `;
    if (!exists.length) {
      return NextResponse.json({ success: false, message: "No inspection exists for this asset on that date." }, { status: 404 });
    }

    const rows = await sql`
      INSERT INTO alert_reviews
        (alert_key, asset_id, inspection_date, level, status, review_note, reviewer_id, reviewer_name, reviewed_at)
      VALUES
        (${review.alertKey}, ${review.assetId}, ${review.inspectionDate}::date, ${review.level}, ${review.status},
         ${review.note}, ${authorization.user.id}::uuid, ${authorization.user.name}, NOW())
      ON CONFLICT (alert_key) DO UPDATE SET
        level = EXCLUDED.level, status = EXCLUDED.status, review_note = EXCLUDED.review_note,
        reviewer_id = EXCLUDED.reviewer_id, reviewer_name = EXCLUDED.reviewer_name, reviewed_at = NOW()
      RETURNING alert_key AS "alertKey", status, review_note AS note, reviewer_name AS reviewer,
                to_char(reviewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "reviewedAt"
    `;
    return NextResponse.json({ success: true, review: rows[0] }, { status: 201 });
  } catch (error) {
    if (isMissingTable(error)) return NextResponse.json({ success: false, message: STORAGE_MISSING }, { status: 503 });
    console.error("Failed to save alert review:", error);
    return NextResponse.json({ success: false, message: "Failed to save the alert review." }, { status: 500 });
  }
}
