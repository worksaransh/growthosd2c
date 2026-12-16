import type { NextRequest } from "next/server";
import { apiUser, assertImportAccess, assertSameOrigin, errorResponse } from "@/lib/imports/api";
import { rollbackImport } from "@/lib/imports/service";

export const runtime = "nodejs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/imports/[id]/rollback">) {
  try {
    assertSameOrigin(request);
    const user = await apiUser();
    const { id } = await ctx.params;
    await assertImportAccess(user, id);
    await rollbackImport(user.businessId, id, user.id);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
