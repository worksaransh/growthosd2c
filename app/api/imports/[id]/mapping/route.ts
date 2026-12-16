import type { NextRequest } from "next/server";
import { apiUser, assertImportAccess, assertSameOrigin, errorResponse, readJson } from "@/lib/imports/api";
import { ImportError } from "@/lib/imports/errors";
import { saveMapping, type MappingInput } from "@/lib/imports/service";
import type { DateOrder } from "@/lib/imports/types";

export const runtime = "nodejs";

function stringRecord(value: unknown, name: string): Record<string, string | null> | undefined {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new ImportError(400, `"${name}" must be an object.`);
  const out: Record<string, string | null> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== null && typeof entry !== "string") throw new ImportError(400, `"${name}.${key}" must be text or empty.`);
    out[key] = entry;
  }
  return out;
}

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/imports/[id]/mapping">) {
  try {
    assertSameOrigin(request);
    const user = await apiUser();
    const { id } = await ctx.params;
    await assertImportAccess(user, id);
    const body = await readJson(request);

    const input: MappingInput = { fields: stringRecord(body.fields, "fields") ?? undefined };
    const dateOrders = stringRecord(body.dateOrders, "dateOrders");
    if (dateOrders) input.dateOrders = dateOrders as Record<string, DateOrder>;
    if (body.headerRow !== undefined) {
      if (typeof body.headerRow !== "number") throw new ImportError(400, '"headerRow" must be a number.');
      input.headerRow = body.headerRow;
    }
    if (body.sheetName !== undefined) {
      if (typeof body.sheetName !== "string") throw new ImportError(400, '"sheetName" must be text.');
      input.sheetName = body.sheetName;
    }
    return Response.json(await saveMapping(user.businessId, id, input));
  } catch (error) {
    return errorResponse(error);
  }
}
