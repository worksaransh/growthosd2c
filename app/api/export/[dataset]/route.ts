import type { NextRequest } from "next/server";
import { hasAccess } from "@/lib/access/permissions";
import { recordAudit } from "@/lib/audit";
import { getBusiness } from "@/lib/business";
import { parseFilters, resolveFilters, todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { EXPORTS, XLSX_ROW_LIMIT, isExportFormat, isExportId, isPeriodless } from "@/lib/export/catalog";
import { sheetToCsv } from "@/lib/export/csv";
import { buildExport } from "@/lib/export/datasets";
import { documentToXlsx } from "@/lib/export/xlsx";
import { apiUser, errorResponse } from "@/lib/imports/api";
import { ImportError } from "@/lib/imports/errors";
import { adCoverage } from "@/lib/metrics/marketing";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { paymentCoverage } from "@/lib/metrics/payments";
import { windowOf } from "@/lib/metrics/period";
import { sampleImportCount } from "@/lib/metrics/sample";
import { orderCoverage } from "@/lib/metrics/sales";

export const runtime = "nodejs";

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "export";

/**
 * Downloads one export as CSV or Excel. It takes the same date filters as the screens (range, from, to, ...), checks the
 * caller may see this data, and builds the file from the same metrics, so it matches what was on screen.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/export/[dataset]">) {
  try {
    const user = await apiUser();
    const { dataset } = await ctx.params;
    if (!isExportId(dataset)) throw new ImportError(404, "That export doesn't exist.");
    if (!hasAccess(user.permissions, EXPORTS[dataset].access)) throw new ImportError(403, "Your role can't download this.");

    const format = request.nextUrl.searchParams.get("format");
    if (!isExportFormat(format)) throw new ImportError(400, "Choose csv or xlsx.");

    const business = await getBusiness(user.businessId);
    const filters = parseFilters(Object.fromEntries(request.nextUrl.searchParams));
    const { range } = resolveFilters(filters, todayInTimezone(business.timezone), business.financialYearStart);

    const [coverage, ads, shipments, payments, sampleImports] = await Promise.all([
      orderCoverage(user.businessId, business.timezone),
      adCoverage(user.businessId),
      shipmentCoverage(user.businessId, business.timezone),
      paymentCoverage(user.businessId, business.timezone),
      sampleImportCount(user.businessId),
    ]);
    const document = await buildExport(dataset, {
      businessId: user.businessId,
      businessName: business.name,
      timeZone: business.timezone,
      range,
      window: windowOf(range, business.timezone),
      personal: hasAccess(user.permissions, "view.customers"),
      granted: user.permissions,
      requestedBy: user.email,
      generatedAt: new Date(),
      coverage,
      adCoverage: ads,
      shipmentCoverage: shipments,
      paymentCoverage: payments,
      sampleImports,
    });

    const rows = document.sheets[0].rows.length;
    if (format === "xlsx" && rows > XLSX_ROW_LIMIT) {
      throw new ImportError(413, `This has ${rows.toLocaleString("en-IN")} rows, too many for an Excel workbook. Download the CSV instead.`);
    }

    const body = format === "csv" ? sheetToCsv(document.sheets[0], business.timezone, document.notes) : await documentToXlsx(document);
    await recordAudit(db, { userId: user.id, action: "export.downloaded", entity: "export", entityId: dataset, after: { format, from: range.from, to: range.to, rows, sampleData: sampleImports > 0 } });

    // Made-up figures say so in the file's own name as well as in its notes, so a forwarded copy can't pass for real data.
    const stamp = isPeriodless(dataset) ? todayInTimezone(business.timezone) : `${range.from}_to_${range.to}`;
    const fileName = `${sampleImports > 0 ? "SAMPLE-" : ""}${slug(business.name)}-${dataset}-${stamp}.${format}`;
    return new Response(typeof body === "string" ? body : new Uint8Array(body), {
      headers: {
        "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
