import type { NextRequest } from "next/server";
import { apiUser, assertImportAccess, assertSameOrigin, errorResponse, readJson } from "@/lib/imports/api";
import { ImportError } from "@/lib/imports/errors";
import { confirmImport } from "@/lib/imports/service";
import type { ImportStrategy } from "@/lib/imports/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest, ctx: RouteContext<"/api/imports/[id]/confirm">) {
  try {
    assertSameOrigin(request);
    const user = await apiUser();
    const { id } = await ctx.params;
    await assertImportAccess(user, id);
    const body = await readJson(request);

    if (body.strategy !== "update_existing" && body.strategy !== "skip_existing") {
      throw new ImportError(400, "Choose whether to update or skip records that already exist.");
    }
    const choice = { strategy: body.strategy as ImportStrategy, saveMapping: body.saveMapping !== false };
    return Response.json(await confirmImport(user.businessId, id, user.id, choice));
  } catch (error) {
    return errorResponse(error);
  }
}
