import { NextResponse } from "next/server";
import { requirePermission } from "../../lib/auth";
import { getSql } from "../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authorization = await requirePermission(request, "import_data");
  if (!authorization.authorized) return authorization.response;
  try {
    const sql = getSql();
    const records = await sql`
      SELECT id::text AS id, data_type AS "dataType", file_name AS "fileName", uploaded_by AS "uploadedBy",
        total_rows AS "totalRows", imported_rows AS imported,
        failed_rows AS failed, duplicate_rows AS duplicates, errors,
        created_at AS "createdAt"
      FROM inspection_import_history ORDER BY created_at DESC LIMIT 100
    `;
    return NextResponse.json({ success: true, records });
  } catch (error) {
    console.error("Failed to retrieve import history:", error);
    return NextResponse.json({ success: false, message: "Failed to retrieve import history. Apply migrations 010 and 011 and check the Neon connection." }, { status: 500 });
  }
}
