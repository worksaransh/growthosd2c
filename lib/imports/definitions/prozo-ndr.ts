// Prozo's NDR report: one row per parcel whose delivery failed (a non-delivery report), with the reason the courier gave and the status of the NDR. It adds
// what the shipments report lacks (why delivery failed) to parcels that report already loaded, so it only ever UPDATES parcels: a row whose AWB isn't in the
// shipments imported yet is left out with a message saying so, never invented as a parcel with no pickup date.
//
// What it changes on a parcel: the reason (when the report gives one; a blank reason never wipes one an earlier report gave), and the failed-attempt count,
// which is raised to at least 1: a parcel on this report has had a delivery attempt fail. It never changes a parcel's status (the shipments report is the
// authority on where a parcel is) and never writes its location: this report's State and City are where the parcel was going, which the shipments report
// may not say, and a location known for 32 of 1,320 parcels would be worse than none.
import { Prisma } from "@/generated/prisma/client";
import { instantOf } from "../date-time";
import { Ledger, chunk, snapshot } from "../ledger";
import type { FieldDef, ImportDefinition, LoadProblem, MappedRecord, NormalizeContext, NormalizeResult, NormalizeRow, ParsedDate } from "../types";
import { rollbackShipments } from "./prozo-shipments";
import { cleanText } from "./shopify-orders";

export const NDR_FIELDS: FieldDef[] = [
  { key: "awb", label: "AWB number", type: "id", required: true, aliases: ["awb", "awb number", "awb no", "awb code", "waybill", "waybill number", "tracking number", "tracking id", "shipping label id"] },
  { key: "ndr_reason", label: "NDR reason", type: "string", aliases: ["ndr reason", "latest ndr reason", "last ndr reason", "non delivery reason", "undelivered reason", "reason"] },
  { key: "ndr_comments", label: "NDR comments", type: "string", aliases: ["ndr comments", "ndr remarks", "comments", "remarks", "courier remarks"] },
  { key: "ndr_status", label: "NDR status", type: "string", aliases: ["ndr status", "ndr state", "action status"] },
  { key: "reported_at", label: "NDR reported date", type: "datetime", aliases: ["ndr reported date", "ndr date", "ndr raised date", "ndr initiated date", "reported date", "reported on"] },
  { key: "attempts", label: "Failed delivery attempts", type: "integer", nonNegative: true, aliases: ["ofd attempts", "attempts", "ndr count", "ndr attempts", "number of attempts", "delivery attempts"], notHeaders: ["total"] },
];

const text = (record: MappedRecord, key: string): string | null => {
  const value = record[key];
  if (value === null || value === undefined) return null;
  return typeof value === "object" ? value.date : String(value);
};
const moment = (record: MappedRecord, key: string): ParsedDate | null => {
  const value = record[key];
  return value !== null && typeof value === "object" ? value : null;
};
const whole = (record: MappedRecord, key: string): number | null => {
  const value = record[key];
  return typeof value === "number" ? value : null;
};

export type NdrDraft = { awb: string; reason: string | null; attempts: number | null; firstRow: number };

/** One draft per parcel. Several rows for one parcel (a second NDR) give the reason of the latest report that has one. */
export function buildNdrDrafts(rows: NormalizeRow[], timeZone: string): { drafts: NdrDraft[]; problems: LoadProblem[] } {
  const groups = new Map<string, NormalizeRow[]>();
  const problems: LoadProblem[] = [];
  for (const row of rows) {
    const awb = cleanText(text(row.record, "awb"));
    if (!awb) {
      problems.push({ row: row.rowNumber, message: "No AWB number, so the row was left out." });
      continue;
    }
    groups.set(awb, [...(groups.get(awb) ?? []), row]);
  }
  const drafts: NdrDraft[] = [];
  for (const [awb, group] of groups) {
    const when = (row: NormalizeRow) => {
      const parsed = moment(row.record, "reported_at");
      return parsed ? instantOf(parsed, timeZone).getTime() : 0;
    };
    const newestFirst = [...group].sort((a, b) => when(b) - when(a) || a.rowNumber - b.rowNumber);
    const reason = newestFirst.map((row) => cleanText(text(row.record, "ndr_reason"))).find((value) => value !== null) ?? null;
    const counts = group.map((row) => whole(row.record, "attempts")).filter((value): value is number => value !== null);
    drafts.push({ awb, reason, attempts: counts.length > 0 ? Math.max(...counts) : null, firstRow: group[0].rowNumber });
  }
  return { drafts, problems };
}

export async function loadNdr(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { drafts, problems } = buildNdrDrafts(rows, ctx.timeZone);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  const found = new Map<string, Awaited<ReturnType<typeof tx.shipment.findMany>>[number]>();
  for (const group of chunk(drafts.map((draft) => draft.awb), 2000)) {
    for (const shipment of await tx.shipment.findMany({ where: { businessId, awb: { in: group } } })) found.set(shipment.awb, shipment);
  }

  for (const draft of drafts) {
    const shipment = found.get(draft.awb);
    if (!shipment) {
      result.skipped += 1;
      problems.push({ row: draft.firstRow, message: `AWB ${draft.awb} isn't in the shipments imported yet, so its reason was left out. Import the shipments report first, then this one.` });
      continue;
    }
    const data: Prisma.ShipmentUncheckedUpdateInput = {};
    // A failed delivery means at least one failed attempt, whatever count the shipments report gave.
    const attempts = Math.max(shipment.ndrAttempts, draft.attempts ?? 1, 1);
    if (attempts !== shipment.ndrAttempts) data.ndrAttempts = attempts;
    // A blank reason never wipes a reason. With "leave existing alone", a parcel that already has one keeps it.
    if (draft.reason && draft.reason !== shipment.ndrReason && (strategy === "update_existing" || shipment.ndrReason === null)) data.ndrReason = draft.reason;
    if (Object.keys(data).length === 0) {
      result.skipped += 1;
      continue;
    }
    await ledger.updated("shipment", [{ id: shipment.id, before: snapshot(shipment) }]);
    await tx.shipment.update({ where: { id: shipment.id }, data: { ...data, updatedByImportId: importId } });
    result.updated += 1;
  }
  return result;
}

export const PROZO_NDR: ImportDefinition = {
  source: "prozo",
  reportType: "ndr",
  label: "NDR report",
  fields: NDR_FIELDS,
  dateField: "reported_at",
  // A parcel with several rows (one per NDR) is loaded together.
  groupKey: ["awb"],
  normalize: loadNdr,
  // It only updates parcels, so undoing it is putting those parcels back as they were.
  rollback: rollbackShipments,
};
