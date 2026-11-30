import { NextResponse } from "next/server";
import { requirePermission } from "../../../lib/auth";
import { getSql } from "../../../lib/db";
import { parseWorkProgramInput } from "../../../lib/work-program-validation";
import { workProgramNotificationHref } from "../../../lib/notification-validation";

export const dynamic = "force-dynamic";

function isMissingWorkProgramSchema(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  return value.code === "42P01" &&
    typeof value.message === "string" &&
    /relation ["']?work_programs["']? does not exist/i.test(value.message);
}

function schemaRequiredResponse() {
  return NextResponse.json({
    success: false,
    message: "Work programs are not available yet. Ask the database owner to apply migration 007_work_programs.sql.",
  }, { status: 409 });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await requirePermission(request, "manage_work_programs");
  if (!authorization.authorized) return authorization.response;

  const { id } = await context.params;
  if (!/^\d{1,18}$/.test(id)) {
    return NextResponse.json({ success: false, message: "Invalid work program ID." }, { status: 400 });
  }

  const input = parseWorkProgramInput(await request.json().catch(() => null));
  if (!input) {
    return NextResponse.json({
      success: false,
      message: "Provide an asset, finding description, work description, PIC, valid due date, and supported status.",
    }, { status: 400 });
  }

  try {
    const sql = getSql();
    const previousRows = await sql`SELECT pic FROM work_programs WHERE id = ${id}::bigint LIMIT 1`;
    if (!previousRows.length) {
      return NextResponse.json({ success: false, message: "Work program was not found." }, { status: 404 });
    }
    const previousPic = String(previousRows[0].pic ?? "");
    const rows = await sql`
      UPDATE work_programs
      SET asset_id = ${input.assetId},
          finding_description = ${input.findingDescription},
          finding_reference = ${input.findingReference},
          work_description = ${input.workDescription},
          pic = ${input.pic},
          due_date = ${input.dueDate}::date,
          status = ${input.status},
          updated_by = ${authorization.user.id}::uuid,
          updated_at = NOW()
      WHERE id = ${id}::bigint
      RETURNING id::text AS id
    `;
    if (!rows.length) {
      return NextResponse.json({ success: false, message: "Work program was not found." }, { status: 404 });
    }
    if (previousPic.trim().toLocaleLowerCase() !== input.pic.toLocaleLowerCase()) {
      const programId = String(rows[0].id);
      const href = workProgramNotificationHref(programId);
      if (href) {
        try {
          await sql`
            INSERT INTO user_notifications (
              user_id, kind, title, message, href, related_type, related_id, event_key
            )
            SELECT
              u.id,
              'assignment',
              'Work program assigned to you',
              'A corrective follow-up for asset ' || ${input.assetId} || ' has been assigned to you.',
              ${href},
              'work_program',
              ${programId},
              'work-program-assignment-' || ${programId}
            FROM users u
            WHERE u.is_active = TRUE
              AND u.role IN ('admin', 'inspector')
              AND u.id <> ${authorization.user.id}::uuid
              AND (
                LOWER(u.name) = LOWER(${input.pic})
                OR LOWER(u.email) = LOWER(${input.pic})
              )
            ON CONFLICT (user_id, event_key) DO NOTHING
          `;
        } catch (notificationError) {
          console.error("Could not create work-program assignment notification:", notificationError);
        }
      }
    }
    return NextResponse.json({ success: true, id: rows[0].id });
  } catch (error) {
    console.error("Failed to update work program:", error);
    if (isMissingWorkProgramSchema(error)) return schemaRequiredResponse();
    if (error && typeof error === "object" && (error as { code?: unknown }).code === "23503") {
      return NextResponse.json({
        success: false,
        message: "The selected asset no longer exists. Refresh the asset list and try again.",
      }, { status: 409 });
    }
    return NextResponse.json({
      success: false,
      message: "Failed to update work program. Check the database connection and server logs.",
    }, { status: 500 });
  }
}
