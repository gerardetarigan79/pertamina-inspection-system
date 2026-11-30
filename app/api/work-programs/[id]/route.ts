import { NextResponse } from "next/server";
import { requirePermission } from "../../../../lib/auth";
import { getSql } from "../../../../lib/db";
import { parseWorkProgramInput } from "../../../../lib/work-program-validation";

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
