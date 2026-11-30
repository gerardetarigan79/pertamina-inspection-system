import { NextResponse } from "next/server";
import { requirePermission } from "../../../lib/auth";
import { getSql } from "../../../lib/db";
import { parseNotificationId } from "../../../lib/notification-validation";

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;

  const { id: rawId } = await context.params;
  const id = parseNotificationId(rawId);
  if (!id) {
    return NextResponse.json({ success: false, message: "Invalid notification ID." }, { status: 400 });
  }

  try {
    const sql = getSql();
    const rows = await sql`
      UPDATE user_notifications
      SET read_at = COALESCE(read_at, NOW())
      WHERE id = ${id}::bigint
        AND user_id = ${authorization.user.id}::uuid
      RETURNING id::text AS id, read_at AS "readAt"
    `;
    if (!rows.length) {
      return NextResponse.json({ success: false, message: "Notification was not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true, notification: rows[0] });
  } catch (error) {
    console.error("Failed to mark notification as read:", error);
    if (isMissingNotificationSchema(error)) return schemaRequiredResponse();
    return NextResponse.json({ success: false, message: "Failed to update notification." }, { status: 500 });
  }
}
