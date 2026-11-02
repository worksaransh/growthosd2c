import type { NextRequest } from "next/server";
import { apiUser, assertImportAccess, assertSameOrigin, errorResponse } from "@/lib/imports/api";
import { requestValidation } from "@/lib/imports/service";

export const runtime = "nodejs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/imports/[id]/validate">) {
  try {
    assertSameOrigin(request);
    const user = await apiUser();
    const { id } = await ctx.params;
    await assertImportAccess(user, id);
    return Response.json(await requestValidation(user.businessId, id, user.id));
  } catch (error) {
    return errorResponse(error);
  }
}
