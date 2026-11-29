import { NextResponse } from "next/server";
import { requirePermission } from "../../lib/auth";

export const dynamic = "force-dynamic";

/** Direct Viewer is an external integration and must not be simulated with sample records. */
export async function GET(request: Request) {
  const authorization = await requirePermission(request, "read_workspace");
  if (!authorization.authorized) return authorization.response;
  return NextResponse.json(
    {
      success: false,
      message: "Direct Viewer integration is not configured. No records were generated or imported.",
    },
    { status: 501 },
  );
}
