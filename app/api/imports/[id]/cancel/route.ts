import type { NextRequest } from "next/server";
import { apiUser, assertImportAccess, assertSameOrigin, errorResponse } from "@/lib/imports/api";
import { cancelImport } from "@/lib/imports/service";

export const runtime = "nodejs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/imports/[id]/cancel">) {
  try {
    assertSameOrigin(request);
    const user = await apiUser();
    const { id } = await ctx.params;
    await assertImportAccess(user, id);
    await cancelImport(user.businessId, id, user.id);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
