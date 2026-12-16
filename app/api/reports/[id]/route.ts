import type { NextRequest } from "next/server";
import { hasAccess } from "@/lib/access/permissions";
import { recordAudit } from "@/lib/audit";
import { getBusiness } from "@/lib/business";
import { filtersProblem, parseFilters, resolveFilters, todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { buildExportContext } from "@/lib/export/context";
import { documentToXlsx } from "@/lib/export/xlsx";
import { apiUser, errorResponse } from "@/lib/imports/api";
import { ImportError } from "@/lib/imports/errors";
import { partsFor, reportById } from "@/lib/reports/catalog";
import { buildReport } from "@/lib/reports/build";

export const runtime = "nodejs";

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "report";

/**
 * Downloads one report as an Excel workbook: the sheets of the exports that belong to it, for the dates chosen (the screens' own filters),
 * with a last sheet saying what is missing. It holds only what the caller's role may see, and says what it left out.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/reports/[id]">) {
  try {
    const user = await apiUser();
    const { id } = await ctx.params;
    const report = reportById(id);
    if (!report) throw new ImportError(404, "That report doesn't exist.");
    if (!hasAccess(user.permissions, "view.reports")) throw new ImportError(403, "Your role can't download reports.");
    if (partsFor(report, user.permissions).included.length === 0) throw new ImportError(403, "Your role can't see anything in this report.");

    const format = request.nextUrl.searchParams.get("format") ?? "xlsx";
    if (format !== "xlsx") throw new ImportError(400, "A report is an Excel workbook with several sheets. For a CSV, download one of its sheets from the Export menu of its screen.");

    const business = await getBusiness(user.businessId);
    const problem = filtersProblem(Object.fromEntries(request.nextUrl.searchParams));
    if (problem) throw new ImportError(400, problem);
    const filters = parseFilters(Object.fromEntries(request.nextUrl.searchParams));
    const { range } = resolveFilters(filters, todayInTimezone(business.timezone), business.financialYearStart);

    const context = await buildExportContext(user, business, range);
    const built = await buildReport(report, context);
    const body = await documentToXlsx(built.document);
    await recordAudit(db, {
      userId: user.id,
      businessId: user.businessId,
      action: "report.downloaded",
      entity: "report",
      entityId: report.id,
      after: { title: report.title, from: range.from, to: range.to, sheets: built.sheets.length, leftOut: built.leftOut.length, sampleData: context.sampleImports > 0 },
    });

    // Made-up figures say so in the file's own name as well as in its notes, so a forwarded copy can't pass for real data.
    const fileName = `${context.sampleImports > 0 ? "SAMPLE-" : ""}${slug(business.name)}-${report.id}-report-${range.from}_to_${range.to}.xlsx`;
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
