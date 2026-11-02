import type { NextRequest } from "next/server";
import { apiUser, assertImportAccess, errorResponse } from "@/lib/imports/api";
import { getImportState } from "@/lib/imports/service";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/imports/[id]">) {
  try {
    const user = await apiUser();
    const { id } = await ctx.params;
    await assertImportAccess(user, id);
    return Response.json(await getImportState(user.businessId, id));
  } catch (error) {
    return errorResponse(error);
  }
}
