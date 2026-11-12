// What every export and report is built from: who asked, for which dates, and how far each kind of imported file reaches. One place, so a
// single export, a report of several and the tests all describe the data the same way.
import { hasAccess, type PermissionKey } from "@/lib/access/permissions";
import type { DateRange } from "@/lib/date-range";
import { adCoverage } from "@/lib/metrics/marketing";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { paymentCoverage } from "@/lib/metrics/payments";
import { windowOf } from "@/lib/metrics/period";
import { sampleImportCount } from "@/lib/metrics/sample";
import { orderCoverage } from "@/lib/metrics/sales";
import type { ExportContext } from "./datasets";

/** Whoever is asking: a signed-in person's permissions arrive as a set from the API and as a list from the session, and either will do. */
export type Requester = { businessId: string; email: string; permissions: Iterable<PermissionKey> };

export async function buildExportContext(user: Requester, business: { name: string; timezone: string }, range: DateRange, generatedAt: Date = new Date()): Promise<ExportContext> {
  const [coverage, ads, shipments, payments, sampleImports] = await Promise.all([
    orderCoverage(user.businessId, business.timezone),
    adCoverage(user.businessId),
    shipmentCoverage(user.businessId, business.timezone),
    paymentCoverage(user.businessId, business.timezone),
    sampleImportCount(user.businessId),
  ]);
  const granted = new Set(user.permissions);
  return {
    businessId: user.businessId,
    businessName: business.name,
    timeZone: business.timezone,
    range,
    window: windowOf(range, business.timezone),
    personal: hasAccess(granted, "view.customers"),
    granted,
    requestedBy: user.email,
    generatedAt,
    coverage,
    adCoverage: ads,
    shipmentCoverage: shipments,
    paymentCoverage: payments,
    sampleImports,
  };
}
