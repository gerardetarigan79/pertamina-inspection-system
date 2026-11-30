import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "../../lib/auth";
import { getSql } from "../../lib/db";
import { parseWorkProgramInput } from "../../lib/work-program-validation";
import { workProgramNotificationHref } from "../../lib/notification-validation";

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

export async function GET(request: NextRequest) {
  const authorization = await requirePermission(request, "manage_work_programs");
  if (!authorization.authorized) return authorization.response;

  try {
    const sql = getSql();
    const rows = await sql`
      SELECT
        wp.id::text AS id,
        wp.asset_id AS "assetId",
        a.asset_name AS "assetName",
        a.department,
        wp.finding_description AS "findingDescription",
        wp.finding_reference AS "findingReference",
        wp.work_description AS "workDescription",
        wp.pic,
        to_char(wp.due_date, 'YYYY-MM-DD') AS "dueDate",
        wp.status,
        wp.created_at AS "createdAt",
        wp.updated_at AS "updatedAt",
        creator.name AS "createdBy",
        updater.name AS "updatedBy"
      FROM work_programs wp
      JOIN assets a ON a.asset_id = wp.asset_id
      JOIN users creator ON creator.id = wp.created_by
      JOIN users updater ON updater.id = wp.updated_by
      ORDER BY
        CASE WHEN wp.status = 'Completed' THEN 1 ELSE 0 END,
        wp.due_date ASC,
        wp.updated_at DESC,
        wp.id DESC
    `;
    return NextResponse.json({ success: true, count: rows.length, programs: rows });
  } catch (error) {
    console.error("Failed to retrieve work programs:", error);
    if (isMissingWorkProgramSchema(error)) return schemaRequiredResponse();
    return NextResponse.json({
      success: false,
      message: "Failed to retrieve work programs. Check the database connection and server logs.",
    }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authorization = await requirePermission(request, "manage_work_programs");
  if (!authorization.authorized) return authorization.response;

  const input = parseWorkProgramInput(await request.json().catch(() => null));
  if (!input) {
    return NextResponse.json({
      success: false,
      message: "Provide an asset, finding description, work description, PIC, valid due date, and supported status.",
    }, { status: 400 });
  }

  try {
    const sql = getSql();
    const rows = await sql`
      INSERT INTO work_programs (
        asset_id, finding_description, finding_reference, work_description,
        pic, due_date, status, created_by, updated_by
      ) VALUES (
        ${input.assetId}, ${input.findingDescription}, ${input.findingReference},
        ${input.workDescription}, ${input.pic}, ${input.dueDate}::date,
        ${input.status}, ${authorization.user.id}::uuid, ${authorization.user.id}::uuid
      )
      RETURNING id::text AS id
    `;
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
            'New work program assigned to you',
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
        // A missing/unavailable notification table must not discard a valid work program.
        console.error("Could not create work-program assignment notification:", notificationError);
      }
    }
    return NextResponse.json({ success: true, id: programId }, { status: 201 });
  } catch (error) {
    console.error("Failed to create work program:", error);
    if (isMissingWorkProgramSchema(error)) return schemaRequiredResponse();
    if (error && typeof error === "object" && (error as { code?: unknown }).code === "23503") {
      return NextResponse.json({
        success: false,
        message: "The selected asset or assigned user no longer exists. Refresh the asset list and try again.",
      }, { status: 409 });
    }
    return NextResponse.json({
      success: false,
      message: "Failed to create work program. Check the database connection and server logs.",
    }, { status: 500 });
  }
}
