// The reconciliation export: every gap found between Shopify's orders, the courier's parcels and the gateway's payments, one row each, with
// what disagrees. Gaps that need a report that hasn't been imported aren't checked, and the notes say so.
import { GAP_INFO, GAP_KINDS, reconciliationGaps } from "@/lib/metrics/reconciliation";
import { CSV_ROW_LIMIT, type ExportId } from "./catalog";
import { col, notes, type ExportContext } from "./datasets";
import type { Cell, ExportDocument } from "./types";

async function reconciliation(ctx: ExportContext): Promise<ExportDocument> {
  const have = { parcels: ctx.shipmentCoverage !== null, payments: ctx.paymentCoverage !== null };
  const rows: Record<string, Cell>[] = [];
  const skipped: string[] = [];
  for (const kind of GAP_KINDS) {
    if (!have[GAP_INFO[kind].needs]) {
      skipped.push(GAP_INFO[kind].title);
      continue;
    }
    for (const row of await reconciliationGaps(ctx.businessId, ctx.window, kind, CSV_ROW_LIMIT)) {
      rows.push({ gap: GAP_INFO[kind].title, ref: row.ref, order: row.orderRef, at: row.at, amount: row.amount, detail: row.detail });
    }
  }
  const id: ExportId = "reconciliation";
  return {
    baseName: id,
    timeZone: ctx.timeZone,
    sheets: [
      {
        name: "Reconciliation gaps",
        columns: [
          col("gap", "Gap", "text", { width: 44 }),
          col("ref", "Order, AWB or payment id", "text", { width: 26 }),
          col("order", "Order it names", "text"),
          col("at", "Date", "date"),
          col("amount", "Amount (₹)", "money"),
          col("detail", "What disagrees", "text", { width: 90 }),
        ],
        rows,
      },
    ],
    notes: notes(ctx, id, [
      ["How to read it", "Nothing forces Shopify, the courier and the gateway to agree: a row is a thing to look at, not always an error. Orders are matched to parcels and payments by order number, Shopify's order id or the payment reference Shopify prints."],
      ["Not checked", skipped.length === 0 ? "Nothing: every report needed was imported." : `${skipped.join("; ")}: the report they need isn't imported.`],
      ...GAP_KINDS.filter((kind) => have[GAP_INFO[kind].needs]).map((kind): [string, string] => [GAP_INFO[kind].title, GAP_INFO[kind].about]),
    ]),
  };
}

export const QUALITY_BUILDERS: Record<"reconciliation", (ctx: ExportContext) => Promise<ExportDocument>> = { reconciliation };
