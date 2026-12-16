// Prozo's shipments report: one row per parcel, with the courier, its status, the dates that matter (pickup, delivery, return
// to origin), what the courier charged, and the cash it collected on delivery. A parcel is identified by its AWB (the
// courier's tracking number). Prozo's own column names are a best guess; the mapping step is the safety net for an export
// that differs, and everything the report does not carry is stored as "not reported" (null), never as zero.
//
// A shipment is kept whether or not its order is in Shopify's export. It is tied to its order by the order reference the
// file gives, when the figures are worked out, so it does not matter which of the two files came first.
import { Prisma, type ShipmentStatus } from "@/generated/prisma/client";
import { linkParcelsToOrders } from "@/lib/orders/link";
import { instantOf } from "../date-time";
import { Ledger, chunk, clearEffects, effectsOf, snapshot } from "../ledger";
import type { FieldDef, ImportDefinition, LoadProblem, MappedRecord, NormalizeContext, NormalizeResult, NormalizeRow, ParsedDate, RowIssue } from "../types";
import { classifyPayment, cleanText } from "./shopify-orders";

// Where a parcel was PICKED UP is not where it is going: a "Pickup State" column read as the delivery state made every parcel go to the warehouse's state.
const PICKUP_WORDS = ["pickup", "origin", "warehouse", "sender", "seller"];

export const SHIPMENT_FIELDS: FieldDef[] = [
  { key: "awb", label: "AWB number", type: "id", required: true, aliases: ["awb", "awb number", "awb no", "awb code", "waybill", "waybill number", "waybill no", "tracking number", "tracking no", "tracking id", "lr number", "lr no"] },
  { key: "order_ref", label: "Order number", type: "string", aliases: ["order id", "order number", "order no", "order name", "client order id", "client order no", "channel order id", "reference number", "reference no", "order reference", "customer order id", "seller order id"] },
  { key: "courier", label: "Courier", type: "string", aliases: ["courier", "courier partner", "courier name", "carrier", "carrier name", "logistics partner", "shipping partner", "transporter"] },
  { key: "status", label: "Shipment status", type: "string", required: true, aliases: ["status", "shipment status", "current status", "delivery status", "tracking status", "order status"] },
  { key: "order_date", label: "Order date", type: "datetime", aliases: ["order date", "order created", "order created date", "created date", "created at", "order placed on"] },
  { key: "shipped_at", label: "Pickup date", type: "datetime", aliases: ["pickup date", "picked up date", "picked up on", "pickup time", "shipped date", "shipped on", "dispatch date", "dispatched on", "manifest date", "shipment date", "shipped at"] },
  { key: "delivered_at", label: "Delivered date", type: "datetime", aliases: ["delivered date", "delivery date", "delivered on", "delivered at", "actual delivery date", "date of delivery"] },
  { key: "rto_at", label: "RTO initiated date", type: "datetime", aliases: ["rto initiated date", "rto initiated on", "rto date", "rto initiated at", "return initiated date"] },
  { key: "rto_delivered_at", label: "RTO delivered date", type: "datetime", aliases: ["rto delivered date", "rto delivered on", "rto received date", "rto received on", "rto delivered at"] },
  { key: "payment_type", label: "Payment mode", type: "string", aliases: ["payment mode", "payment method", "payment type", "order type", "payment"] },
  { key: "cod_amount", label: "COD amount", type: "currency", nonNegative: true, aliases: ["cod amount", "cod value", "collectable amount", "collectible amount", "amount to collect", "cod to collect"] },
  { key: "order_value", label: "Order value", type: "currency", nonNegative: true, aliases: ["order value", "order amount", "invoice value", "invoice amount", "declared value", "order total", "total order value", "product value"] },
  { key: "freight", label: "Freight charges", type: "currency", aliases: ["freight charges", "freight", "freight charge", "forward charges", "forward freight", "shipping charges", "shipping charge", "shipping cost", "base freight", "delivery charges", "merchant price"] },
  { key: "cod_fee", label: "COD charges", type: "currency", aliases: ["cod charges", "cod charge", "cod fee", "cod handling charges", "cod handling fee"] },
  { key: "rto_cost", label: "RTO charges", type: "currency", aliases: ["rto charges", "rto charge", "rto freight", "reverse charges", "reverse freight", "rto shipping charges", "return charges", "merchant price rto"] },
  { key: "other_charges", label: "Other charges", type: "currency", aliases: ["other charges", "additional charges", "extra charges", "surcharge", "fuel surcharge", "handling charges", "insurance charges"] },
  { key: "total_charges", label: "Total charges", type: "currency", aliases: ["total charges", "total freight", "total shipping charges", "total shipping cost", "total amount charged", "billed amount", "final charges", "net charges", "total cost", "total freight charges"] },
  { key: "state", label: "Delivery state", type: "string", aliases: ["state", "delivery state", "consignee state", "ship to state", "destination state", "customer state", "shipping state"], notHeaders: PICKUP_WORDS },
  { key: "city", label: "Delivery city", type: "string", aliases: ["city", "delivery city", "consignee city", "destination city", "customer city", "shipping city"], notHeaders: PICKUP_WORDS },
  { key: "pincode", label: "Delivery pincode", type: "string", aliases: ["pincode", "pin code", "pin", "zip", "zip code", "postal code", "delivery pincode", "destination pincode", "consignee pincode", "customer pincode", "shipping pincode"], notHeaders: PICKUP_WORDS },
  { key: "zone", label: "Zone", type: "string", aliases: ["zone", "shipping zone", "delivery zone", "courier zone"] },
  { key: "ndr_attempts", label: "Failed delivery attempts", type: "integer", nonNegative: true, aliases: ["ndr count", "ndr attempts", "ndr attempt count", "number of ndr", "undelivered attempts", "failed attempts", "failed delivery attempts"], notHeaders: ["total"] },
  // Prozo's "Total Attempts" counts every attempt including the one that delivered the parcel, so a parcel delivered first time has 1. It is not a failed count.
  { key: "total_attempts", label: "Total delivery attempts", type: "integer", nonNegative: true, aliases: ["total attempts", "total delivery attempts", "attempts", "attempt count", "delivery attempts", "number of attempts"] },
  { key: "ndr_reason", label: "NDR reason", type: "string", aliases: ["ndr reason", "last ndr reason", "latest ndr reason", "ndr remark", "ndr remarks", "undelivered reason", "non delivery reason", "failure reason", "reason for failed delivery"] },
  { key: "warehouse", label: "Warehouse", type: "string", aliases: ["warehouse", "warehouse name", "pickup location", "pickup warehouse", "pickup address name", "origin warehouse", "fulfilment center", "fulfillment center"] },
  { key: "cod_remitted_at", label: "COD remittance date", type: "date", aliases: ["cod remittance date", "remittance date", "cod remitted on", "cod remitted date", "cod settlement date", "cod paid date", "remitted on"] },
  { key: "cod_remittance_ref", label: "COD remittance reference", type: "string", aliases: ["cod remittance utr", "remittance utr", "remittance id", "remittance reference", "cod remittance id", "cod utr", "utr number", "utr"] },
];

// ── Reading rows ───────────────────────────────────────────────────────────────────────────────

const text = (record: MappedRecord, key: string): string | null => {
  const value = record[key];
  if (value === null || value === undefined) return null;
  return typeof value === "object" ? value.date : String(value);
};
const money = (record: MappedRecord, key: string): number | null => {
  const value = record[key];
  return typeof value === "number" ? value : null;
};
const moment = (record: MappedRecord, key: string): ParsedDate | null => {
  const value = record[key];
  return value !== null && typeof value === "object" ? value : null;
};

// A courier names its statuses its own way. These patterns are tried in order, so the specific ones ("RTO delivered") win
// over the general ones ("delivered"); an unrecognised status is not guessed at: it falls back to what the dates say.
const STATUS_RULES: [RegExp, ShipmentStatus][] = [
  [/\brto\b|\brts\b|return(ed)? to (origin|seller|shipper|warehouse|sender|merchant)|return to origin/, "rto"],
  [/cancel/, "cancelled"],
  [/\blost\b|damag|destroy|misplac|stolen|missing|shortage/, "lost"],
  [/undeliver|not delivered|non[- ]?delivery|delivery (attempt|failed|exception|unsuccessful)|(failed|unsuccessful) (delivery|attempt)|attempt(ed)?\b|\bndr\b|refus|not available|unavailable|address (issue|incorrect|not found|incomplete)|consignee/, "ndr"],
  [/(pickup|pick up|manifest\w*|shipment|order)\s*(pending|scheduled|created|booked|generated)|not (yet )?(picked|shipped|dispatched)|ready to ship|awaiting pickup|awaiting/, "shipped"],
  [/out for delivery|\bofd\b|in[- ]?transit|reached|arrived|\bhub\b|dispatch|forwarded|vehicle|on the way|shipped/, "in_transit"],
  [/deliver/, "delivered"],
  [/pick.?up|picked|manifest|processing|created|booked|label|scheduled|\bnew\b|pending/, "shipped"],
];

export type StatusHints = { delivered: boolean; rto: boolean; rtoDelivered: boolean };

/**
 * Which of our statuses a courier's own status text means. `known` is false when no pattern matched and the answer comes
 * from the dates alone. A recorded delivery or return date settles a soft status ("in transit", "undelivered"), because
 * a courier that wrote the date knew; it does not override a cancellation or a loss.
 */
export function classifyShipmentStatus(raw: string | null, hints: StatusHints): { status: ShipmentStatus; known: boolean } {
  // Prozo writes its statuses with underscores ("FAILED_DELIVERY", "OUT_FOR_DELIVERY", "RTO_INTRANSIT"). To a pattern an underscore is part of a word, so
  // \brto\b never matched "rto_intransit" and "out for delivery" never matched "out_for_delivery", and both fell through to the plain "deliver" rule: a
  // parcel out for delivery, or one whose delivery failed, was stored as delivered. Underscores are read as the spaces they stand for.
  const label = (raw?.trim().toLowerCase() ?? "").replace(/_+/g, " ");
  let matched: ShipmentStatus | null = null;
  for (const [pattern, status] of STATUS_RULES) {
    if (pattern.test(label)) {
      matched = status;
      break;
    }
  }
  if (matched === "cancelled" || matched === "lost") return { status: matched, known: true };
  if (matched === "rto") return { status: "rto", known: true };
  if (hints.rto || hints.rtoDelivered) return { status: "rto", known: matched !== null };
  if (hints.delivered) return { status: "delivered", known: matched !== null };
  if (matched) return { status: matched, known: true };
  return { status: "in_transit", known: false };
}

/** Excel turns a long number (an AWB) into 1.23457E+13 when a CSV is opened and saved: the digits are gone for good. */
const SHORTENED_NUMBER = /^\d+(?:\.\d+)?e[+-]?\d+$/i;

/** Rules that span fields: the day a shipment counts in, and an AWB that Excel has already spoiled. */
export function checkShipment(record: MappedRecord): RowIssue[] {
  const issues: RowIssue[] = [];
  const awb = text(record, "awb")?.trim();
  if (awb && SHORTENED_NUMBER.test(awb)) {
    issues.push({
      code: "awb_shortened",
      severity: "error",
      field: "awb",
      message: `"${awb}" is a number Excel has shortened, so the real AWB is lost. Download the report again and open it as a CSV, or format the column as text first.`,
      value: awb,
    });
  }
  // The day a shipment counts in is its pickup; a report with no pickup date is read by the order's date.
  if (!moment(record, "shipped_at") && moment(record, "order_date")) record.shipped_at = record.order_date;
  if (!moment(record, "shipped_at")) {
    issues.push({ code: "required_missing", severity: "error", field: "shipped_at", message: "A pickup date (or an order date) is needed to say which day this shipment counts in" });
  }
  return issues;
}

export type ShipmentDraft = {
  awb: string;
  courier: string;
  orderRef: string | null;
  status: ShipmentStatus;
  statusKnown: boolean;
  rawStatus: string | null;
  warehouseName: string | null;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  rtoAt: Date | null;
  rtoDeliveredAt: Date | null;
  paymentType: "cod" | "prepaid" | null;
  codAmount: number | null;
  orderValue: number | null;
  forwardShippingCost: number | null;
  codFee: number | null;
  rtoCost: number | null;
  otherCharges: number | null;
  totalCharges: number | null;
  state: string | null;
  city: string | null;
  pincode: string | null;
  zone: string | null;
  ndrAttempts: number;
  ndrReason: string | null;
  codRemittedAt: Date | null;
  codRemittanceRef: string | null;
  firstRow: number;
};

/**
 * How many delivery attempts failed. A report that says so (an NDR count) is taken as it is. Prozo's report gives TOTAL attempts, which include the one
 * that delivered the parcel: a parcel delivered first time has 1 and no failures, so a delivered parcel, or one out for delivery now (its latest attempt
 * hasn't failed yet), has one fewer failure than attempts; every attempt of any other parcel failed. Nothing reported is 0.
 */
export function failedAttempts(reported: (number | null)[], totals: (number | null)[], status: ShipmentStatus, rawStatus: string | null): number {
  const given = reported.filter((value): value is number => value !== null);
  if (given.length > 0) return Math.max(0, ...given);
  const all = totals.filter((value): value is number => value !== null);
  if (all.length === 0) return 0;
  const total = Math.max(...all);
  const underway = /out[ _]for[ _]delivery|\bofd\b/i.test(rawStatus ?? "");
  return status === "delivered" || underway ? Math.max(0, total - 1) : total;
}

/** An order reference as a person would write it: no "#", no stray spaces. */
export const cleanRef = (value: string | null): string | null => {
  const cleaned = cleanText(value)?.replace(/^#+/, "").trim() ?? "";
  return cleaned === "" ? null : cleaned;
};

/**
 * Turns rows into one draft per AWB. A report with several rows for one parcel (one per item, say) gives the same parcel
 * once: each column is read from the first row that has it, and the most failed attempts any row reports is kept.
 */
export function buildShipmentDrafts(rows: NormalizeRow[], timeZone: string): { drafts: ShipmentDraft[]; problems: LoadProblem[] } {
  const groups = new Map<string, NormalizeRow[]>();
  const problems: LoadProblem[] = [];
  for (const row of rows) {
    const awb = cleanText(text(row.record, "awb"));
    if (!awb) {
      problems.push({ row: row.rowNumber, message: "No AWB number, so the row was left out." });
      continue;
    }
    const group = groups.get(awb);
    if (group) group.push(row);
    else groups.set(awb, [row]);
  }

  const drafts: ShipmentDraft[] = [];
  for (const [awb, group] of groups) {
    const pick = <T>(read: (record: MappedRecord) => T | null): T | null => {
      for (const { record } of group) {
        const value = read(record);
        if (value !== null) return value;
      }
      return null;
    };
    const pickText = (field: string) => pick((record) => cleanText(text(record, field)));
    const pickMoney = (field: string) => pick((record) => money(record, field));
    const pickWhen = (field: string) => {
      const parsed = pick((record) => moment(record, field));
      return parsed ? instantOf(parsed, timeZone) : null;
    };

    const shippedAt = pickWhen("shipped_at");
    if (!shippedAt) {
      problems.push({ row: group[0].rowNumber, message: `AWB ${awb} has no pickup or order date, so it was left out.` });
      continue;
    }
    const deliveredAt = pickWhen("delivered_at");
    const rtoAt = pickWhen("rto_at");
    const rtoDeliveredAt = pickWhen("rto_delivered_at");
    const rawStatus = pickText("status");
    const { status, known } = classifyShipmentStatus(rawStatus, { delivered: deliveredAt !== null, rto: rtoAt !== null, rtoDelivered: rtoDeliveredAt !== null });
    const payment = classifyPayment(pickText("payment_type"));

    drafts.push({
      awb,
      courier: pickText("courier") ?? "Unknown",
      orderRef: cleanRef(pickText("order_ref")),
      status,
      statusKnown: known,
      rawStatus,
      warehouseName: pickText("warehouse"),
      shippedAt,
      deliveredAt,
      rtoAt,
      rtoDeliveredAt,
      paymentType: payment === "unknown" ? null : payment,
      codAmount: pickMoney("cod_amount"),
      orderValue: pickMoney("order_value"),
      forwardShippingCost: pickMoney("freight"),
      codFee: pickMoney("cod_fee"),
      rtoCost: pickMoney("rto_cost"),
      otherCharges: pickMoney("other_charges"),
      totalCharges: pickMoney("total_charges"),
      state: pickText("state"),
      city: pickText("city"),
      pincode: pickText("pincode"),
      zone: pickText("zone"),
      ndrAttempts: failedAttempts(
        group.map(({ record }) => money(record, "ndr_attempts")),
        group.map(({ record }) => money(record, "total_attempts")),
        status,
        rawStatus,
      ),
      ndrReason: pickText("ndr_reason"),
      codRemittedAt: pickWhen("cod_remitted_at"),
      codRemittanceRef: pickText("cod_remittance_ref"),
      firstRow: group[0].rowNumber,
    });
  }
  return { drafts, problems };
}

// ── Loading ────────────────────────────────────────────────────────────────────────────────────

/** Every column a draft carries. On an update only the ones the new file reported are written: a report without a cost column must not wipe the costs an earlier one gave. */
function shipmentData(draft: ShipmentDraft) {
  const data = {
    courier: draft.courier,
    orderRef: draft.orderRef,
    status: draft.status,
    rawStatus: draft.rawStatus,
    warehouseName: draft.warehouseName,
    shippedAt: draft.shippedAt,
    deliveredAt: draft.deliveredAt,
    rtoAt: draft.rtoAt,
    rtoDeliveredAt: draft.rtoDeliveredAt,
    paymentType: draft.paymentType,
    codAmount: draft.codAmount,
    orderValue: draft.orderValue,
    forwardShippingCost: draft.forwardShippingCost,
    codFee: draft.codFee,
    rtoCost: draft.rtoCost,
    otherCharges: draft.otherCharges,
    totalCharges: draft.totalCharges,
    state: draft.state,
    city: draft.city,
    pincode: draft.pincode,
    zone: draft.zone,
    ndrAttempts: draft.ndrAttempts,
    ndrReason: draft.ndrReason,
    codRemittedAt: draft.codRemittedAt,
    codRemittanceRef: draft.codRemittanceRef,
  };
  return data;
}

const reportedOnly = <T extends Record<string, unknown>>(data: T): Partial<T> => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== null)) as Partial<T>;

export async function loadShipments(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { drafts, problems } = buildShipmentDrafts(rows, ctx.timeZone);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  const existing = new Map(
    (await tx.shipment.findMany({ where: { businessId, awb: { in: drafts.map((draft) => draft.awb) } } })).map((shipment) => [shipment.awb, shipment]),
  );

  const fresh = drafts.filter((draft) => !existing.has(draft.awb));
  if (fresh.length > 0) {
    const created = await tx.shipment.createManyAndReturn({
      data: fresh.map((draft) => ({ businessId, awb: draft.awb, createdByImportId: importId, ...shipmentData(draft) })),
      select: { id: true },
    });
    await ledger.created("shipment", created.map((shipment) => shipment.id));
    result.created += created.length;
  }

  const changing = drafts.filter((draft) => existing.has(draft.awb));
  if (strategy === "skip_existing") {
    result.skipped += changing.length;
    return result;
  }
  if (changing.length > 0) {
    await ledger.updated("shipment", changing.map((draft) => ({ id: existing.get(draft.awb)!.id, before: snapshot(existing.get(draft.awb)) })));
    for (const draft of changing) {
      const data: Prisma.ShipmentUncheckedUpdateInput = { ...reportedOnly(shipmentData(draft)), status: draft.status, updatedByImportId: importId };
      await tx.shipment.update({ where: { id: existing.get(draft.awb)!.id }, data });
    }
    result.updated += changing.length;
  }
  return result;
}

// ── Undoing ────────────────────────────────────────────────────────────────────────────────────

/** Puts back what the import changed, and removes the parcels it created. */
export async function rollbackShipments({ tx, importId }: { tx: Prisma.TransactionClient; businessId: string; importId: string }): Promise<void> {
  const effects = await effectsOf(tx, importId, "shipment");
  for (const group of chunk(effects.filter((entry) => entry.action === "updated"))) {
    for (const effect of group) {
      const before = effect.before as Record<string, unknown> | null;
      if (!before) continue;
      const { id: _id, ...scalars } = before;
      void _id;
      await tx.shipment.updateMany({ where: { id: effect.entityId }, data: scalars as Prisma.ShipmentUncheckedUpdateManyInput });
    }
  }
  for (const ids of chunk(effects.filter((entry) => entry.action === "created").map((entry) => entry.entityId))) {
    await tx.shipment.deleteMany({ where: { id: { in: ids } } });
  }
  await clearEffects(tx, importId);
}

export const PROZO_SHIPMENTS: ImportDefinition = {
  source: "prozo",
  reportType: "shipments",
  label: "Shipments",
  fields: SHIPMENT_FIELDS,
  dateField: "shipped_at",
  // A parcel with several rows (one per item) is loaded together.
  groupKey: ["awb"],
  checkRecord: checkShipment,
  // Parcels whose AWB is already on an order complete the link to it.
  normalize: async (ctx, rows) => {
    const result = await loadShipments(ctx, rows);
    await linkParcelsToOrders(ctx.tx, ctx.businessId);
    return result;
  },
  rollback: rollbackShipments,
};
