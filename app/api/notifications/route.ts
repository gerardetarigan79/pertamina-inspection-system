import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "../../lib/auth";
import { getSql } from "../../lib/db";

export const dynamic = "force-dynamic";

function isMissingNotificationSchema(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === "42P01" &&
    typeof value.message === "string" &&
    /relation ["']?user_notifications["']? does not exist/i.test(value.message);
}

function schemaRequiredResponse() {
  return NextResponse.json({
    success: false,
    message: "In-app notifications are not available yet. Ask the database owner to apply migration 008_in_app_notifications.sql.",
  }, { status: 409 });
}

export async function GET(request: NextRequest) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;

  try {
    const sql = getSql();

    // Materialize one idempotent alert per overdue, still-open work program
    // and per active Admin/Inspector who can open the Work programs detail.
    await sql`
      INSERT INTO user_notifications (
        user_id, kind, title, message, href,
        related_type, related_id, event_key
      )
      SELECT
        u.id,
        'alert',
        'Overdue work program',
        'Work program for ' || a.asset_id || ' (' || a.asset_name ||
          ') assigned to ' || wp.pic || ' is past its due date.',
        '/?page=Work%20programs&workProgramId=' || wp.id::text,
        'work_program',
        wp.id::text,
        'work-program-overdue-' || wp.id::text
      FROM work_programs wp
      JOIN assets a ON a.asset_id = wp.asset_id
      CROSS JOIN users u
      WHERE u.is_active = TRUE
        AND u.role IN ('admin', 'inspector')
        AND wp.due_date < CURRENT_DATE
        AND wp.status NOT IN ('Completed', 'Cancelled')
      ON CONFLICT (user_id, event_key) DO NOTHING
    `;

    const [rows, counts] = await Promise.all([
      sql`
        SELECT
          id::text AS id,
          kind,
          title,
          message,
          href,
          related_type AS "relatedType",
          related_id AS "relatedId",
          read_at AS "readAt",
          created_at AS "createdAt"
        FROM user_notifications
        WHERE user_id = ${authorization.user.id}::uuid
        ORDER BY created_at DESC, id DESC
        LIMIT 30
      `,
      sql`
        SELECT COUNT(*)::int AS count
        FROM user_notifications
        WHERE user_id = ${authorization.user.id}::uuid
          AND read_at IS NULL
      `,
    ]);

    return NextResponse.json({
      success: true,
      notifications: rows,
      unreadCount: Number(counts[0]?.count ?? 0),
    });
  } catch (error) {
    console.error("Failed to retrieve notifications:", error);
    if (isMissingNotificationSchema(error)) return schemaRequiredResponse();
    return NextResponse.json({
      success: false,
      message: "Failed to retrieve notifications. Check the database connection and server logs.",
    }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    (body as Record<string, unknown>).markAllRead !== true) {
    return NextResponse.json({
      success: false,
      message: "Set markAllRead to true to clear the unread notification count.",
    }, { status: 400 });
  }

  try {
    const sql = getSql();
    const rows = await sql`
      UPDATE user_notifications
      SET read_at = NOW()
      WHERE user_id = ${authorization.user.id}::uuid
        AND read_at IS NULL
      RETURNING id
    `;
    return NextResponse.json({ success: true, updated: rows.length });
  } catch (error) {
    console.error("Failed to mark notifications as read:", error);
    if (isMissingNotificationSchema(error)) return schemaRequiredResponse();
    return NextResponse.json({ success: false, message: "Failed to update notifications." }, { status: 500 });
  }
}
