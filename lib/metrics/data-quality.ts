// What is wrong or missing in the data that has been imported, in plain words: records that can't be used the way a screen needs, reports
// that leave gaps, and costs that haven't been entered. Each check says how many records have the problem out of how many were looked at,
// why it matters, and what to do. A check that finds nothing is shown too: knowing it passed is part of knowing the data.
import { Prisma } from "@/generated/prisma/client";
import { loadCostSetup } from "@/lib/costs/queries";
import { db } from "@/lib/db";
import { adCoverage } from "./marketing";
import { shipmentCoverage } from "./operations";
import { paymentCoverage } from "./payments";
import { orderCoverage } from "./sales";
import type { ImportCoverage } from "./coverage";

export type CheckArea = "Orders" | "Shipments" | "Payments" | "Reports" | "Costs";
export const CHECK_AREAS: readonly CheckArea[] = ["Orders", "Shipments", "Payments", "Reports", "Costs"];

export type QualityCheck = {
  key: string;
  area: CheckArea;
  title: string;
  /** How many records have the problem, out of how many were looked at, and what they are called. */
  count: number;
  of: number;
  unit: string;
  /** Plain words: what was found, why it matters, what to do. */
  what: string;
  why: string;
  fix: string;
  /** A few concrete records, so the problem can be found. */
  examples: string[];
  link?: { href: string; label: string };
};

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));

type CountRow = { bad: number; total: number; examples: string[] | null };

/** One check over a table: how many rows are bad out of how many, and up to five examples. */
async function counted(query: Prisma.Sql): Promise<{ bad: number; total: number; examples: string[] }> {
  const [row] = await db.$queryRaw<CountRow[]>(query);
  return { bad: f(row?.bad), total: f(row?.total), examples: (row?.examples ?? []).filter(Boolean).slice(0, 5) };
}

const span = (from: string, to: string) => (from === to ? from : `${from} to ${to}`);

/** The days between the first and last imported day that no file covered, as a check on the reports of one source. */
function gapCheck(key: string, what: string, coverage: ImportCoverage, link: QualityCheck["link"]): QualityCheck | null {
  if (!coverage) return null;
  const days = coverage.gaps.reduce((sum, gap) => sum + (Date.parse(`${gap.to}T00:00:00Z`) - Date.parse(`${gap.from}T00:00:00Z`)) / 86_400_000 + 1, 0);
  const total = (Date.parse(`${coverage.to}T00:00:00Z`) - Date.parse(`${coverage.from}T00:00:00Z`)) / 86_400_000 + 1;
  return {
    key,
    area: "Reports",
    title: `${what} files leave no gap`,
    count: days,
    of: total,
    unit: "days between the first and last imported day",
    what: days === 0 ? `${what} are imported for ${span(coverage.from, coverage.to)} with no day missing.` : `${what} are imported for ${span(coverage.from, coverage.to)}, but nothing is imported for ${coverage.gaps.map((gap) => span(gap.from, gap.to)).join(", ")}.`,
    why: "A period that crosses a gap shows less than really happened, and the screens call it partial.",
    fix: "Export those days from the source and import them.",
    examples: coverage.gaps.slice(0, 5).map((gap) => span(gap.from, gap.to)),
    link,
  };
}

export async function qualityChecks(businessId: string, timeZone: string): Promise<QualityCheck[]> {
  const [orders, parcels, payments, ads, costs, expenseCount] = await Promise.all([
    orderCoverage(businessId, timeZone),
    shipmentCoverage(businessId, timeZone),
    paymentCoverage(businessId, timeZone),
    adCoverage(businessId),
    loadCostSetup(businessId),
    db.expense.count({ where: { businessId } }),
  ]);
  const checks: QualityCheck[] = [];
  const costMaster = { href: "/profitability/cost-master", label: "Open Cost Master" };
  const reconcile = { href: "/data/reconciliation", label: "Open Reconciliation" };
  const importCenter = { href: "/data/import-center", label: "Open the Import Center" };

  if (orders) {
    const [lines, buyers, states, methods, free, duplicates] = await Promise.all([
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE oi.sku IS NULL OR btrim(oi.sku) = '')::int AS bad, COUNT(*)::int AS total,
               (array_agg(DISTINCT oi.title) FILTER (WHERE oi.sku IS NULL OR btrim(oi.sku) = ''))[1:5] AS examples
        FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.business_id = ${businessId} AND o.cancelled_at IS NULL`),
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE customer_id IS NULL)::int AS bad, COUNT(*)::int AS total,
               (array_agg(order_number ORDER BY order_date DESC) FILTER (WHERE customer_id IS NULL))[1:5] AS examples
        FROM orders WHERE business_id = ${businessId} AND cancelled_at IS NULL`),
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE shipping_state IS NULL OR btrim(shipping_state) = '')::int AS bad, COUNT(*)::int AS total,
               (array_agg(order_number ORDER BY order_date DESC) FILTER (WHERE shipping_state IS NULL OR btrim(shipping_state) = ''))[1:5] AS examples
        FROM orders WHERE business_id = ${businessId} AND cancelled_at IS NULL`),
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE payment_type IS NULL OR payment_type = 'unknown')::int AS bad, COUNT(*)::int AS total,
               (array_agg(DISTINCT payment_method) FILTER (WHERE payment_type IS NULL OR payment_type = 'unknown'))[1:5] AS examples
        FROM orders WHERE business_id = ${businessId} AND cancelled_at IS NULL`),
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE total = 0)::int AS bad, COUNT(*)::int AS total,
               (array_agg(order_number ORDER BY order_date DESC) FILTER (WHERE total = 0))[1:5] AS examples
        FROM orders WHERE business_id = ${businessId}`),
      counted(Prisma.sql`
        SELECT COUNT(*)::int AS bad, (SELECT COUNT(*) FROM orders WHERE business_id = ${businessId})::int AS total, array_agg(order_number) AS examples
        FROM (SELECT order_number FROM orders WHERE business_id = ${businessId} GROUP BY order_number HAVING COUNT(*) > 1 LIMIT 50) d`),
    ]);
    checks.push(
      {
        key: "lines_without_sku", area: "Orders", title: "Every order line has a SKU", count: lines.bad, of: lines.total, unit: "order lines",
        what: lines.bad === 0 ? "Every line on the orders that stood has a SKU." : `${lines.bad.toLocaleString("en-IN")} line items on orders that stood have no SKU.`,
        why: "A line with no SKU can't be given a product cost, so its margin is overstated; sales tables group it by its name instead.",
        fix: "Give the variant a SKU in Shopify and import the orders again, or set a store-wide product cost in Cost Master.",
        examples: lines.examples, link: costMaster,
      },
      {
        key: "orders_without_buyer", area: "Orders", title: "Every order says who bought", count: buyers.bad, of: buyers.total, unit: "orders that stood",
        what: buyers.bad === 0 ? "Every order that stood has an email or a phone number." : `${buyers.bad.toLocaleString("en-IN")} orders that stood have neither an email nor a phone number.`,
        why: "Their revenue is counted, but the buyer can't be told apart, so new, returning and repeat customer figures leave them out.",
        fix: "Include the customer's email or phone in the Shopify export (some exports leave contact columns out).",
        examples: buyers.examples,
      },
      {
        key: "orders_without_state", area: "Orders", title: "Every order has a state", count: states.bad, of: states.total, unit: "orders that stood",
        what: states.bad === 0 ? "Every order that stood has a shipping state." : `${states.bad.toLocaleString("en-IN")} orders that stood have no shipping state.`,
        why: "Revenue and shipping by state put them under \"Unknown\".",
        fix: "Include the shipping province in the export.",
        examples: states.examples,
      },
      {
        key: "orders_payment_unknown", area: "Orders", title: "Every order says how it was paid", count: methods.bad, of: methods.total, unit: "orders that stood",
        what: methods.bad === 0 ? "Every order that stood says whether it was paid online or on delivery." : `${methods.bad.toLocaleString("en-IN")} orders that stood have a payment method that isn't recognised or is blank.`,
        why: "They count as neither cash on delivery nor paid online, so the split and the payment-fee estimates leave them out.",
        fix: "Include the payment method column in the export; the screens read \"Cash on Delivery\" as COD and any gateway as online.",
        examples: methods.examples,
      },
      {
        key: "orders_zero_value", area: "Orders", title: "No order has a total of zero", count: free.bad, of: free.total, unit: "orders",
        what: free.bad === 0 ? "No order is for nothing." : `${free.bad.toLocaleString("en-IN")} orders have a total of ₹0.`,
        why: "Free, replacement or test orders count as orders, which lowers the average order value.",
        fix: "Check they are meant to be there; cancel test orders in Shopify.",
        examples: free.examples,
      },
      {
        key: "duplicate_order_numbers", area: "Orders", title: "No order number is used twice", count: duplicates.bad, of: duplicates.total, unit: "order numbers",
        what: duplicates.bad === 0 ? "Every order number appears once." : `${duplicates.bad.toLocaleString("en-IN")} order numbers belong to more than one order.`,
        why: "Parcels and payments are tied to orders by number, so a repeated number can tie one to the wrong order.",
        fix: "Look at those orders in Shopify; the numbers should be unique.",
        examples: duplicates.examples,
      },
    );
  }

  if (parcels) {
    const [noRef, noCharge, noDate, orphans] = await Promise.all([
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE order_ref IS NULL)::int AS bad, COUNT(*)::int AS total, (array_agg(awb ORDER BY shipped_at DESC) FILTER (WHERE order_ref IS NULL))[1:5] AS examples
        FROM shipments WHERE business_id = ${businessId}`),
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE total_charges IS NULL AND forward_shipping_cost IS NULL AND cod_fee IS NULL AND rto_cost IS NULL AND other_charges IS NULL)::int AS bad, COUNT(*)::int AS total,
               (array_agg(awb ORDER BY shipped_at DESC) FILTER (WHERE total_charges IS NULL AND forward_shipping_cost IS NULL AND cod_fee IS NULL AND rto_cost IS NULL AND other_charges IS NULL))[1:5] AS examples
        FROM shipments WHERE business_id = ${businessId} AND status <> 'cancelled'`),
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE delivered_at IS NULL)::int AS bad, COUNT(*)::int AS total, (array_agg(awb ORDER BY shipped_at DESC) FILTER (WHERE delivered_at IS NULL))[1:5] AS examples
        FROM shipments WHERE business_id = ${businessId} AND status = 'delivered'`),
      counted(Prisma.sql`
        SELECT COUNT(*)::int AS bad, (SELECT COUNT(*) FROM shipments WHERE business_id = ${businessId})::int AS total, (array_agg(awb))[1:5] AS examples
        FROM shipments sh WHERE sh.business_id = ${businessId}
          AND (sh.order_ref IS NULL OR (
            NOT EXISTS (SELECT 1 FROM orders o WHERE o.business_id = sh.business_id AND lower(regexp_replace(o.order_number, '^#+', '')) = lower(sh.order_ref))
            AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.business_id = sh.business_id AND o.shopify_order_id = sh.order_ref)))
          AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.business_id = sh.business_id AND o.shopify_order_id = sh.linked_order_id)`),
    ]);
    checks.push(
      {
        key: "parcels_no_order_ref", area: "Shipments", title: "Every parcel names its order", count: noRef.bad, of: noRef.total, unit: "parcels",
        what: noRef.bad === 0 ? "Every parcel in the report names an order." : `${noRef.bad.toLocaleString("en-IN")} parcels name no order.`,
        why: "A parcel can only be tied to its order by the order reference; without one its charges and status can't reach the margin or the RTO figures for that order.",
        fix: "Include the order number column in the shipments report (the mapping step can point it at the right column).",
        examples: noRef.examples, link: reconcile,
      },
      {
        key: "parcels_no_charge", area: "Shipments", title: "Every parcel has a courier charge", count: noCharge.bad, of: noCharge.total, unit: "parcels that weren't cancelled",
        what: noCharge.bad === 0 ? "Every parcel that wasn't cancelled has a charge." : `${noCharge.bad.toLocaleString("en-IN")} parcels have no charge in the report.`,
        why: "Their cost is not counted as free: shipping cost covers only the parcels that came with one, or uses the Shipping estimate from Cost Master.",
        fix: "Import a report that carries the freight and COD charges, or set a Shipping estimate in Cost Master.",
        examples: noCharge.examples, link: costMaster,
      },
      {
        key: "delivered_without_date", area: "Shipments", title: "Every delivered parcel has a delivery date", count: noDate.bad, of: noDate.total, unit: "delivered parcels",
        what: noDate.bad === 0 ? "Every delivered parcel has its delivery date." : `${noDate.bad.toLocaleString("en-IN")} delivered parcels have no delivery date.`,
        why: "They can't be included in the average delivery time.",
        fix: "Include the delivered-on date in the shipments report.",
        examples: noDate.examples,
      },
      {
        key: "parcels_unmatched", area: "Shipments", title: "Every parcel has its order in Shopify", count: orphans.bad, of: orphans.total, unit: "parcels",
        what: orphans.bad === 0 ? "Every parcel is tied to a Shopify order." : `${orphans.bad.toLocaleString("en-IN")} parcels have no order in the imported orders.`,
        why: "Their order may predate the import, or the reference may be wrong. They are kept and counted in shipping, but can't be tied to an order's margin or payment.",
        fix: "Import the older Shopify orders, or check the references.",
        examples: orphans.examples, link: reconcile,
      },
    );
  }

  if (payments) {
    const [noFee, orphans, stale] = await Promise.all([
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE gateway_fee IS NULL)::int AS bad, COUNT(*)::int AS total, (array_agg(gateway_transaction_id ORDER BY transacted_at DESC) FILTER (WHERE gateway_fee IS NULL))[1:5] AS examples
        FROM transactions WHERE business_id = ${businessId} AND status = 'success'`),
      counted(Prisma.sql`
        WITH s AS (SELECT t.id, t.gateway_transaction_id, t.order_ref, t.merchant_txn_id FROM transactions t WHERE t.business_id = ${businessId} AND t.status = 'success'),
        matched AS (
          SELECT s.id FROM s JOIN orders o ON o.business_id = ${businessId} AND lower(regexp_replace(o.order_number, '^#+', '')) = lower(s.order_ref) WHERE s.order_ref IS NOT NULL
          UNION SELECT s.id FROM s JOIN orders o ON o.business_id = ${businessId} AND o.payment_reference = s.merchant_txn_id WHERE s.merchant_txn_id IS NOT NULL
          UNION SELECT s.id FROM s JOIN orders o ON o.business_id = ${businessId} AND o.payment_reference = s.gateway_transaction_id)
        SELECT COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM matched m WHERE m.id = s.id))::int AS bad, COUNT(*)::int AS total,
               (array_agg(s.gateway_transaction_id) FILTER (WHERE NOT EXISTS (SELECT 1 FROM matched m WHERE m.id = s.id)))[1:5] AS examples
        FROM s`),
      counted(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE transacted_at < now() - interval '7 days')::int AS bad, COUNT(*)::int AS total,
               (array_agg(gateway_transaction_id ORDER BY transacted_at) FILTER (WHERE transacted_at < now() - interval '7 days'))[1:5] AS examples
        FROM transactions WHERE business_id = ${businessId} AND status = 'pending'`),
    ]);
    checks.push(
      {
        key: "success_no_fee", area: "Payments", title: "Every successful payment has its fee", count: noFee.bad, of: noFee.total, unit: "successful payments",
        what: noFee.bad === 0 ? "Every successful payment carries the gateway's fee." : `${noFee.bad.toLocaleString("en-IN")} successful payments carry no fee.`,
        why: "Their fee is not counted as free: gateway fees cover only the payments that came with one, or use the payment-fee estimate from Cost Master.",
        fix: "Import a report with the fee and GST columns, or the settlement report, or set a payment-fee estimate in Cost Master.",
        examples: noFee.examples, link: costMaster,
      },
      {
        key: "payments_unmatched", area: "Payments", title: "Every successful payment has its order in Shopify", count: orphans.bad, of: orphans.total, unit: "successful payments",
        what: orphans.bad === 0 ? "Every successful payment is tied to a Shopify order." : `${orphans.bad.toLocaleString("en-IN")} successful payments have no order in the imported orders.`,
        why: "Their order may predate the import. They are counted in payments, but can't be tied to an order's margin.",
        fix: "Import the older Shopify orders, or check the order numbers the gateway report names.",
        examples: orphans.examples, link: reconcile,
      },
      {
        key: "payments_stale_pending", area: "Payments", title: "No payment has been pending for more than a week", count: stale.bad, of: stale.total, unit: "pending payments",
        what: stale.bad === 0 ? "No payment has been left pending for a week." : `${stale.bad.toLocaleString("en-IN")} payments have been pending for more than a week.`,
        why: "A payment that never resolves is neither a success nor a failure in the success rate.",
        fix: "Import a newer transactions report: the gateway usually settles them one way or the other.",
        examples: stale.examples,
      },
    );
  }

  for (const check of [
    gapCheck("orders_gaps", "Shopify orders", orders, importCenter),
    gapCheck("ads_gaps", "Ad reports", ads, importCenter),
    gapCheck("shipments_gaps", "Prozo shipments", parcels, importCenter),
    gapCheck("payments_gaps", "PayU transactions", payments, importCenter),
  ]) {
    if (check) checks.push(check);
  }

  if (orders) {
    const sold = costs.coverage;
    checks.push({
      key: "skus_without_cost", area: "Costs", title: "Every SKU that sold has a product cost", count: sold.skusSold - sold.skusCosted, of: sold.skusSold, unit: "SKUs",
      what: sold.skusSold === sold.skusCosted ? "Every SKU that has sold has a product cost today." : `${(sold.skusSold - sold.skusCosted).toLocaleString("en-IN")} of ${sold.skusSold.toLocaleString("en-IN")} SKUs that have sold have no product cost today.`,
      why: "Without a cost a SKU's margin would only repeat its revenue. The margin screens leave the cost out, say so, and show no margin at all while no SKU has one.",
      fix: "Import Shopify's products file (the Cost per item column) or type the costs in Cost Master.",
      examples: costs.skus.filter((row) => row.cost === null && row.revenue > 0).slice(0, 5).map((row) => row.sku), link: costMaster,
    });
    checks.push({
      key: "expenses_entered", area: "Costs", title: "Expenses are entered", count: expenseCount === 0 ? 1 : 0, of: 1, unit: "missing inputs",
      what: expenseCount > 0 ? `${expenseCount.toLocaleString("en-IN")} expenses are entered.` : "No expense (rent, salaries, software) is entered.",
      why: "Without them the P&L stops at contribution and says operating profit can't be worked out.",
      fix: "Add them in Cost Master.",
      examples: [], link: costMaster,
    });
  }
  return checks;
}

export type ImportQuality = {
  id: string;
  fileName: string;
  source: string;
  report: string;
  status: string;
  at: Date;
  totalRows: number;
  rejected: number;
  duplicates: number;
  warnings: number;
  /** The most common problems the review found, in the importer's words. */
  issues: { message: string; count: number; severity: string }[];
};

type SummaryJson = {
  totalRows?: number;
  invalidRows?: number;
  duplicateRows?: number;
  warningRows?: number;
  issues?: { code: string; severity: string; field?: string; count: number; examples?: { message: string }[] }[];
};

/** The latest imports and what their review found: rows that were rejected, repeated or only warned about. */
export async function importQuality(businessId: string, limit = 20): Promise<ImportQuality[]> {
  const rows = await db.import.findMany({
    where: { businessId, status: { in: ["complete", "failed", "rolled_back", "ready"] } },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { dataSource: { select: { type: true, displayName: true } } },
  });
  return rows.map((row) => {
    const summary = (row.summary ?? {}) as SummaryJson;
    return {
      id: row.id,
      fileName: row.fileName,
      source: row.dataSource.displayName,
      report: row.reportType.replace(/_/g, " "),
      status: row.status,
      at: row.createdAt,
      totalRows: summary.totalRows ?? row.rowCount,
      rejected: summary.invalidRows ?? 0,
      duplicates: summary.duplicateRows ?? 0,
      warnings: summary.warningRows ?? 0,
      issues: (summary.issues ?? [])
        .filter((issue) => issue.code !== "summary_row")
        .slice(0, 3)
        .map((issue) => ({ message: issue.examples?.[0]?.message ?? issue.code.replace(/_/g, " "), count: issue.count, severity: issue.severity })),
    };
  });
}
