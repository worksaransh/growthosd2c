// PayU's merchant reports: transactions (every payment attempt), refunds, and settlements (payouts to the bank). The column
// names below are a best guess at PayU's own; the mapping step is the safety net for an export that differs, and everything a
// report does not carry is stored as "not reported" (null), never as zero.
//
// A record belongs to the business, not to an order: a failed attempt never became an order, and a payment whose order is not
// in Shopify's export is still kept. It is tied to its order, when the figures are worked out, by the order number the report
// names or by the payment reference Shopify prints, so it does not matter which file was imported first.
import { Prisma, type TransactionStatus } from "@/generated/prisma/client";
import { instantOf } from "../date-time";
import { Ledger, chunk, clearEffects, effectsOf, snapshot } from "../ledger";
import type { FieldDef, ImportDefinition, LoadProblem, MappedRecord, NormalizeContext, NormalizeResult, NormalizeRow, ParsedDate, RowIssue } from "../types";
import { classifyPayment, cleanText } from "./shopify-orders";

const GATEWAY = "payu";

// ── Fields ─────────────────────────────────────────────────────────────────────────────────────

const PAYU_ID: FieldDef = {
  key: "payu_id",
  label: "PayU transaction ID",
  type: "id",
  aliases: ["payu id", "payuid", "mihpayid", "payu transaction id", "payu txn id", "payu ref no", "payu reference", "transaction id", "txn id"],
};
const MERCHANT_TXN: FieldDef = {
  key: "txn_id",
  label: "Merchant transaction ID",
  type: "id",
  aliases: ["merchant transaction id", "merchant txn id", "merchant txnid", "txnid", "merchant reference", "merchant ref no", "merchant order id", "merchant transaction reference"],
};
const ORDER_REF: FieldDef = {
  key: "order_ref",
  label: "Order number",
  type: "string",
  aliases: ["order id", "order number", "order no", "order name", "order reference", "shopify order id", "shopify order number", "udf1"],
};

export const TRANSACTION_FIELDS: FieldDef[] = [
  PAYU_ID,
  MERCHANT_TXN,
  ORDER_REF,
  { key: "date", label: "Transaction date", type: "datetime", required: true, aliases: ["transaction date", "date", "added on", "addedon", "txn date", "created on", "payment date", "transaction time", "request date"] },
  { key: "amount", label: "Amount", type: "currency", required: true, nonNegative: true, aliases: ["amount", "transaction amount", "gross amount", "txn amount", "amount paid", "original amount"] },
  { key: "status", label: "Status", type: "string", required: true, aliases: ["status", "transaction status", "txn status", "payment status"] },
  { key: "mode", label: "Payment mode", type: "string", aliases: ["mode", "payment mode", "payment method", "payment type", "payment source", "mode of payment"] },
  { key: "bank", label: "Bank", type: "string", aliases: ["bank", "bank name", "issuing bank", "bankcode"] },
  { key: "fee", label: "Gateway fee", type: "currency", aliases: ["fee", "service fee", "processing fee", "convenience fee", "mdr", "pg fee", "gateway fee", "transaction fee", "commission"] },
  { key: "tax", label: "GST on the fee", type: "currency", aliases: ["service tax", "gst", "tax", "igst", "gst on fee", "tax on fee", "fee gst"] },
  { key: "net_amount", label: "Settlement amount", type: "currency", aliases: ["net amount", "settlement amount", "net settlement amount", "net amount settled", "amount settled", "net payable"] },
  { key: "settled_at", label: "Settlement date", type: "date", aliases: ["settlement date", "settled on", "settled at", "payout date", "settlement completed on"] },
  { key: "settlement_ref", label: "Settlement reference (UTR)", type: "string", aliases: ["utr", "utr number", "settlement utr", "settlement id", "settlement reference", "bank utr"] },
  { key: "email", label: "Customer email", type: "string", aliases: ["email", "customer email", "buyer email"] },
  { key: "failure_reason", label: "Failure reason", type: "string", aliases: ["error message", "error code", "failure reason", "reason", "error", "unmapped status"] },
];

export const REFUND_FIELDS: FieldDef[] = [
  { key: "refund_id", label: "Refund ID", type: "id", aliases: ["refund id", "refund request id", "request id", "refund reference", "refund txn id", "cancel request id"] },
  { ...PAYU_ID, aliases: ["payu id", "payuid", "mihpayid", "payu transaction id", "payu txn id", "transaction id", "txn id"] },
  MERCHANT_TXN,
  ORDER_REF,
  { key: "amount", label: "Refund amount", type: "currency", required: true, nonNegative: true, aliases: ["refund amount", "amount refunded", "refunded amount", "amount"] },
  { key: "date", label: "Refund date", type: "datetime", required: true, aliases: ["refund date", "refunded on", "date", "request date", "refund initiated date", "processed on"] },
  { key: "status", label: "Refund status", type: "string", aliases: ["refund status", "status"] },
  { key: "reason", label: "Reason", type: "string", aliases: ["reason", "refund reason", "remark", "remarks"] },
];

export const SETTLEMENT_FIELDS: FieldDef[] = [
  { key: "settlement_ref", label: "Settlement reference (UTR)", type: "string", required: true, aliases: ["settlement id", "utr", "utr number", "settlement utr", "payout id", "settlement reference", "settlement ref"] },
  { key: "settled_at", label: "Settlement date", type: "date", required: true, aliases: ["settlement date", "settled on", "payout date", "date", "settlement completed on"] },
  { key: "gross", label: "Gross amount", type: "currency", aliases: ["gross amount", "total amount", "transaction amount", "total transaction amount", "amount"] },
  { key: "fees", label: "Fees", type: "currency", aliases: ["fees", "fee", "mdr", "service fee", "total fees", "commission", "charges"] },
  { key: "tax", label: "GST on the fees", type: "currency", aliases: ["gst", "tax", "service tax", "igst"] },
  { key: "refunds", label: "Refunds adjusted", type: "currency", aliases: ["refund amount", "refunds", "refunded amount", "refund adjusted", "refunds adjusted"] },
  { key: "net", label: "Net amount paid out", type: "currency", required: true, aliases: ["net amount", "net settlement amount", "settlement amount", "net payout", "amount settled", "net payable"] },
  { key: "count", label: "Transaction count", type: "integer", nonNegative: true, aliases: ["transaction count", "no of transactions", "number of transactions", "txn count"] },
  { key: "status", label: "Settlement status", type: "string", aliases: ["settlement status", "status"] },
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
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** An id as people write it: no apostrophe Excel adds, no stray spaces. */
export const cleanId = (value: string | null): string | null => {
  const cleaned = cleanText(value)?.trim() ?? "";
  return cleaned === "" ? null : cleaned;
};

/** The order number as a person would write it: no "#". */
export const cleanOrderRef = (value: string | null): string | null => {
  const cleaned = cleanId(value)?.replace(/^#+/, "").trim() ?? "";
  return cleaned === "" ? null : cleaned;
};

/** PayU's transaction ids are 18 digits long: Excel turns them into 4.03994E+17 when a CSV is opened and saved, and the real id is gone. */
const SHORTENED_NUMBER = /^\d+(?:\.\d+)?e[+-]?\d+$/i;

function shortenedIdIssue(record: MappedRecord, key: string, label: string): RowIssue[] {
  const id = text(record, key)?.trim();
  if (!id || !SHORTENED_NUMBER.test(id)) return [];
  return [
    {
      code: "id_shortened",
      severity: "error",
      field: key,
      message: `"${id}" is a number Excel has shortened, so the real ${label} is lost. Download the report again and open it as a CSV, or format the column as text first.`,
      value: id,
    },
  ];
}

// The status words a gateway uses. Tried in order, so the specific ones ("unsuccessful") win over the general ones ("success").
const STATUS_RULES: [RegExp, TransactionStatus][] = [
  [/charge ?back|dispute/, "chargeback"],
  [/refund/, "refunded"],
  [/unsuccess|fail|bounce|declin|reject|error|dropped|timed? ?out|expired|denied/, "failed"],
  [/cancel|abandon/, "cancelled"],
  [/pending|initiated|in ?progress|awaiting|processing|on ?hold|unknown|created/, "pending"],
  [/success|captured|complete|paid|settle|credited|approved/, "success"],
];

/** Which of our statuses a gateway's own status text means. `known` is false when nothing matched, and the payment is left pending (not guessed to have worked). */
export function classifyPaymentStatus(raw: string | null): { status: TransactionStatus; known: boolean } {
  const label = raw?.trim().toLowerCase() ?? "";
  for (const [pattern, status] of STATUS_RULES) if (pattern.test(label)) return { status, known: true };
  return { status: "pending", known: false };
}

/** Normalises the gateway's payment mode ("CC", "Credit Card", "UPI", "NB"...) to words people read, keeping unfamiliar ones as written. */
export function paymentModeLabel(raw: string | null): string | null {
  const label = raw?.trim() ?? "";
  if (label === "") return null;
  const lower = label.toLowerCase();
  if (/^(cc|credit ?card)$/.test(lower)) return "Credit card";
  if (/^(dc|debit ?card)$/.test(lower)) return "Debit card";
  if (/^(nb|net ?banking|netbanking)$/.test(lower)) return "Net banking";
  if (/^upi$|\bupi\b/.test(lower)) return "UPI";
  if (/wallet|^(cash|wal)$/.test(lower)) return "Wallet";
  if (/emi/.test(lower)) return "EMI";
  if (/cod|cash on delivery/.test(lower)) return "Cash on delivery";
  return label;
}

export function checkTransaction(record: MappedRecord): RowIssue[] {
  const issues = [...shortenedIdIssue(record, "payu_id", "PayU transaction ID"), ...shortenedIdIssue(record, "txn_id", "merchant transaction ID")];
  if (!text(record, "payu_id") && !text(record, "txn_id")) {
    issues.push({ code: "required_missing", severity: "error", field: "payu_id", message: "A PayU transaction ID or a merchant transaction ID is needed to tell this payment from the others" });
  }
  return issues;
}

export function checkRefund(record: MappedRecord): RowIssue[] {
  return [...shortenedIdIssue(record, "payu_id", "PayU transaction ID"), ...shortenedIdIssue(record, "refund_id", "refund ID")];
}

export type TransactionDraft = {
  key: string;
  payuId: string | null;
  merchantTxnId: string | null;
  orderRef: string | null;
  amount: number;
  status: TransactionStatus;
  statusKnown: boolean;
  rawStatus: string | null;
  paymentMethod: string | null;
  bank: string | null;
  fee: number | null;
  tax: number | null;
  settlementAmount: number | null;
  settledAt: Date | null;
  settlementRef: string | null;
  failureReason: string | null;
  customerEmail: string | null;
  transactedAt: Date;
  firstRow: number;
};

/**
 * Turns rows into one draft per payment. A report that lists the same payment on several rows (a status change, say) gives it
 * once: each column is read from the first row that has it. The payment is known by PayU's id, else by the merchant's.
 */
export function buildTransactionDrafts(rows: NormalizeRow[], timeZone: string): { drafts: TransactionDraft[]; problems: LoadProblem[] } {
  const groups = new Map<string, NormalizeRow[]>();
  const problems: LoadProblem[] = [];
  for (const row of rows) {
    const key = cleanId(text(row.record, "payu_id")) ?? cleanId(text(row.record, "txn_id"));
    if (!key) {
      problems.push({ row: row.rowNumber, message: "No transaction ID, so the row was left out." });
      continue;
    }
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }

  const drafts: TransactionDraft[] = [];
  for (const [key, group] of groups) {
    const pick = <T>(read: (record: MappedRecord) => T | null): T | null => {
      for (const { record } of group) {
        const value = read(record);
        if (value !== null) return value;
      }
      return null;
    };
    const pickText = (field: string) => pick((record) => cleanText(text(record, field)));
    const pickMoney = (field: string) => pick((record) => money(record, field));
    const when = pick((record) => moment(record, "date"));
    const amount = pickMoney("amount");
    if (!when || amount === null) {
      problems.push({ row: group[0].rowNumber, message: `Transaction ${key} has no date or amount, so it was left out.` });
      continue;
    }
    const settled = pick((record) => moment(record, "settled_at"));
    const rawStatus = pickText("status");
    const { status, known } = classifyPaymentStatus(rawStatus);
    const mode = pickText("mode");

    drafts.push({
      key,
      payuId: cleanId(pickText("payu_id")),
      merchantTxnId: cleanId(pickText("txn_id")),
      orderRef: cleanOrderRef(pickText("order_ref")),
      amount,
      status,
      statusKnown: known,
      rawStatus,
      // Shopify's own wording for cash on delivery isn't a gateway mode; leave it as the report wrote it.
      paymentMethod: classifyPayment(mode) === "cod" ? "Cash on delivery" : paymentModeLabel(mode),
      bank: pickText("bank"),
      fee: pickMoney("fee"),
      tax: pickMoney("tax"),
      settlementAmount: pickMoney("net_amount"),
      settledAt: settled ? instantOf(settled, timeZone) : null,
      settlementRef: pickText("settlement_ref"),
      failureReason: pickText("failure_reason"),
      customerEmail: pickText("email")?.toLowerCase() ?? null,
      transactedAt: instantOf(when, timeZone),
      firstRow: group[0].rowNumber,
    });
  }
  return { drafts, problems };
}

export type RefundDraft = {
  key: string;
  payuId: string | null;
  merchantTxnId: string | null;
  orderRef: string | null;
  amount: number;
  refundedAt: Date;
  rawStatus: string | null;
  reason: string | null;
  firstRow: number;
};

/** A refund is known by its own id; a report with none identifies it by the payment, the amount and the day, so the same refund isn't loaded twice. */
export function refundKeyOf(refundId: string | null, payment: string | null, amount: number, day: string): string {
  return refundId ?? `${payment ?? "unknown"}|${amount.toFixed(2)}|${day}`;
}

export function buildRefundDrafts(rows: NormalizeRow[], timeZone: string): { drafts: RefundDraft[]; problems: LoadProblem[] } {
  const drafts = new Map<string, RefundDraft>();
  const problems: LoadProblem[] = [];
  for (const { rowNumber, record } of rows) {
    const when = moment(record, "date");
    const amount = money(record, "amount");
    if (!when || amount === null) {
      problems.push({ row: rowNumber, message: "No refund date or amount, so the row was left out." });
      continue;
    }
    const payuId = cleanId(text(record, "payu_id"));
    const merchantTxnId = cleanId(text(record, "txn_id"));
    const key = refundKeyOf(cleanId(text(record, "refund_id")), payuId ?? merchantTxnId, amount, when.date);
    if (drafts.has(key)) continue; // the same refund listed twice
    drafts.set(key, {
      key,
      payuId,
      merchantTxnId,
      orderRef: cleanOrderRef(text(record, "order_ref")),
      amount,
      refundedAt: instantOf(when, timeZone),
      rawStatus: cleanText(text(record, "status")),
      reason: cleanText(text(record, "reason")),
      firstRow: rowNumber,
    });
  }
  return { drafts: [...drafts.values()], problems };
}

export type SettlementDraft = {
  key: string;
  settledAt: Date;
  gross: number | null;
  fees: number | null;
  tax: number | null;
  refunds: number | null;
  net: number;
  count: number | null;
  rawStatus: string | null;
  firstRow: number;
};

export function buildSettlementDrafts(rows: NormalizeRow[], timeZone: string): { drafts: SettlementDraft[]; problems: LoadProblem[] } {
  const drafts = new Map<string, SettlementDraft>();
  const problems: LoadProblem[] = [];
  for (const { rowNumber, record } of rows) {
    const key = cleanId(text(record, "settlement_ref"));
    const when = moment(record, "settled_at");
    const net = money(record, "net");
    if (!key || !when || net === null) {
      problems.push({ row: rowNumber, message: "No settlement reference, date or net amount, so the row was left out." });
      continue;
    }
    const known = drafts.get(key);
    if (known) {
      // One payout listed in parts (a row per merchant account, say): the parts add up to the payout.
      known.net = round2(known.net + net);
      known.gross = known.gross === null && money(record, "gross") === null ? null : round2((known.gross ?? 0) + (money(record, "gross") ?? 0));
      known.fees = known.fees === null && money(record, "fees") === null ? null : round2((known.fees ?? 0) + (money(record, "fees") ?? 0));
      known.tax = known.tax === null && money(record, "tax") === null ? null : round2((known.tax ?? 0) + (money(record, "tax") ?? 0));
      known.refunds = known.refunds === null && money(record, "refunds") === null ? null : round2((known.refunds ?? 0) + (money(record, "refunds") ?? 0));
      known.count = known.count === null && money(record, "count") === null ? null : (known.count ?? 0) + (money(record, "count") ?? 0);
      continue;
    }
    drafts.set(key, {
      key,
      settledAt: instantOf(when, timeZone),
      gross: money(record, "gross"),
      fees: money(record, "fees"),
      tax: money(record, "tax"),
      refunds: money(record, "refunds"),
      net,
      count: money(record, "count"),
      rawStatus: cleanText(text(record, "status")),
      firstRow: rowNumber,
    });
  }
  return { drafts: [...drafts.values()], problems };
}

// ── Loading ────────────────────────────────────────────────────────────────────────────────────

const reportedOnly = <T extends Record<string, unknown>>(data: T): Partial<T> => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== null)) as Partial<T>;

function transactionData(draft: TransactionDraft) {
  return {
    merchantTxnId: draft.merchantTxnId,
    orderRef: draft.orderRef,
    amount: draft.amount,
    status: draft.status,
    rawStatus: draft.rawStatus,
    paymentMethod: draft.paymentMethod,
    bank: draft.bank,
    gatewayFee: draft.fee,
    gatewayTax: draft.tax,
    settlementAmount: draft.settlementAmount,
    settledAt: draft.settledAt,
    settlementRef: draft.settlementRef,
    failureReason: draft.failureReason,
    customerEmail: draft.customerEmail,
    transactedAt: draft.transactedAt,
  };
}

export async function loadTransactions(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { drafts, problems } = buildTransactionDrafts(rows, ctx.timeZone);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  // A payment may have been loaded under its merchant id by one report and under PayU's id by another: look under both.
  const keys = [...new Set(drafts.flatMap((draft) => [draft.key, draft.payuId, draft.merchantTxnId].filter((key): key is string => key !== null)))];
  const existing = new Map<string, Awaited<ReturnType<typeof tx.transaction.findMany>>[number]>();
  for (const group of chunk(keys, 5000)) {
    for (const row of await tx.transaction.findMany({ where: { businessId, gateway: GATEWAY, OR: [{ gatewayTransactionId: { in: group } }, { merchantTxnId: { in: group } }] } })) {
      existing.set(row.gatewayTransactionId, row);
      if (row.merchantTxnId) existing.set(row.merchantTxnId, row);
    }
  }
  const found = (draft: TransactionDraft) => [draft.key, draft.payuId, draft.merchantTxnId].map((key) => (key ? existing.get(key) : undefined)).find((row) => row !== undefined);

  const fresh = drafts.filter((draft) => !found(draft));
  if (fresh.length > 0) {
    const created = await tx.transaction.createManyAndReturn({
      data: fresh.map((draft) => ({ businessId, gateway: GATEWAY, gatewayTransactionId: draft.key, createdByImportId: importId, ...transactionData(draft) })),
      select: { id: true },
    });
    await ledger.created("transaction", created.map((row) => row.id));
    result.created += created.length;
  }

  const changing = drafts.filter((draft) => found(draft));
  if (strategy === "skip_existing") {
    result.skipped += changing.length;
    return result;
  }
  if (changing.length > 0) {
    await ledger.updated("transaction", changing.map((draft) => ({ id: found(draft)!.id, before: snapshot(found(draft)) })));
    for (const draft of changing) {
      const data: Prisma.TransactionUncheckedUpdateInput = { ...reportedOnly(transactionData(draft)), status: draft.status, updatedByImportId: importId };
      await tx.transaction.update({ where: { id: found(draft)!.id }, data });
    }
    result.updated += changing.length;
  }
  return result;
}

export async function loadRefunds(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { drafts, problems } = buildRefundDrafts(rows, ctx.timeZone);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  const existing = new Map<string, Awaited<ReturnType<typeof tx.paymentRefund.findMany>>[number]>();
  for (const group of chunk(drafts.map((draft) => draft.key), 5000)) {
    for (const row of await tx.paymentRefund.findMany({ where: { businessId, gateway: GATEWAY, refundKey: { in: group } } })) existing.set(row.refundKey, row);
  }
  const dataOf = (draft: RefundDraft) => ({
    gatewayTransactionId: draft.payuId,
    merchantTxnId: draft.merchantTxnId,
    orderRef: draft.orderRef,
    amount: draft.amount,
    refundedAt: draft.refundedAt,
    rawStatus: draft.rawStatus,
    reason: draft.reason,
  });

  const fresh = drafts.filter((draft) => !existing.has(draft.key));
  if (fresh.length > 0) {
    const created = await tx.paymentRefund.createManyAndReturn({
      data: fresh.map((draft) => ({ businessId, gateway: GATEWAY, refundKey: draft.key, createdByImportId: importId, ...dataOf(draft) })),
      select: { id: true },
    });
    await ledger.created("paymentRefund", created.map((row) => row.id));
    result.created += created.length;
  }
  const changing = drafts.filter((draft) => existing.has(draft.key));
  if (strategy === "skip_existing") {
    result.skipped += changing.length;
    return result;
  }
  if (changing.length > 0) {
    await ledger.updated("paymentRefund", changing.map((draft) => ({ id: existing.get(draft.key)!.id, before: snapshot(existing.get(draft.key)) })));
    for (const draft of changing) {
      await tx.paymentRefund.update({ where: { id: existing.get(draft.key)!.id }, data: { ...reportedOnly(dataOf(draft)), amount: draft.amount, refundedAt: draft.refundedAt, updatedByImportId: importId } });
    }
    result.updated += changing.length;
  }
  return result;
}

export async function loadSettlements(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { drafts, problems } = buildSettlementDrafts(rows, ctx.timeZone);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  const existing = new Map<string, Awaited<ReturnType<typeof tx.paymentSettlement.findMany>>[number]>();
  for (const group of chunk(drafts.map((draft) => draft.key), 5000)) {
    for (const row of await tx.paymentSettlement.findMany({ where: { businessId, gateway: GATEWAY, settlementKey: { in: group } } })) existing.set(row.settlementKey, row);
  }
  const dataOf = (draft: SettlementDraft) => ({
    settledAt: draft.settledAt,
    grossAmount: draft.gross,
    fees: draft.fees,
    tax: draft.tax,
    refundsAdjusted: draft.refunds,
    netAmount: draft.net,
    transactionCount: draft.count,
    rawStatus: draft.rawStatus,
  });

  const fresh = drafts.filter((draft) => !existing.has(draft.key));
  if (fresh.length > 0) {
    const created = await tx.paymentSettlement.createManyAndReturn({
      data: fresh.map((draft) => ({ businessId, gateway: GATEWAY, settlementKey: draft.key, createdByImportId: importId, ...dataOf(draft) })),
      select: { id: true },
    });
    await ledger.created("paymentSettlement", created.map((row) => row.id));
    result.created += created.length;
  }
  const changing = drafts.filter((draft) => existing.has(draft.key));
  if (strategy === "skip_existing") {
    result.skipped += changing.length;
    return result;
  }
  if (changing.length > 0) {
    await ledger.updated("paymentSettlement", changing.map((draft) => ({ id: existing.get(draft.key)!.id, before: snapshot(existing.get(draft.key)) })));
    for (const draft of changing) {
      await tx.paymentSettlement.update({ where: { id: existing.get(draft.key)!.id }, data: { ...reportedOnly(dataOf(draft)), settledAt: draft.settledAt, netAmount: draft.net, updatedByImportId: importId } });
    }
    result.updated += changing.length;
  }
  return result;
}

// ── Undoing ────────────────────────────────────────────────────────────────────────────────────

type Tx = Prisma.TransactionClient;
type Restorer = (id: string, scalars: Record<string, unknown>) => Promise<unknown>;

async function rollbackEntity(tx: Tx, importId: string, entity: "transaction" | "paymentRefund" | "paymentSettlement", restore: Restorer, remove: (ids: string[]) => Promise<unknown>) {
  const effects = await effectsOf(tx, importId, entity);
  for (const group of chunk(effects.filter((entry) => entry.action === "updated"))) {
    for (const effect of group) {
      const before = effect.before as Record<string, unknown> | null;
      if (!before) continue;
      const { id: _id, ...scalars } = before;
      void _id;
      await restore(effect.entityId, scalars);
    }
  }
  for (const ids of chunk(effects.filter((entry) => entry.action === "created").map((entry) => entry.entityId))) await remove(ids);
}

export async function rollbackTransactions({ tx, importId }: { tx: Tx; businessId: string; importId: string }): Promise<void> {
  await rollbackEntity(tx, importId, "transaction", (id, data) => tx.transaction.updateMany({ where: { id }, data: data as Prisma.TransactionUncheckedUpdateManyInput }), (ids) => tx.transaction.deleteMany({ where: { id: { in: ids } } }));
  await clearEffects(tx, importId);
}

export async function rollbackRefunds({ tx, importId }: { tx: Tx; businessId: string; importId: string }): Promise<void> {
  await rollbackEntity(tx, importId, "paymentRefund", (id, data) => tx.paymentRefund.updateMany({ where: { id }, data: data as Prisma.PaymentRefundUncheckedUpdateManyInput }), (ids) => tx.paymentRefund.deleteMany({ where: { id: { in: ids } } }));
  await clearEffects(tx, importId);
}

export async function rollbackSettlements({ tx, importId }: { tx: Tx; businessId: string; importId: string }): Promise<void> {
  await rollbackEntity(tx, importId, "paymentSettlement", (id, data) => tx.paymentSettlement.updateMany({ where: { id }, data: data as Prisma.PaymentSettlementUncheckedUpdateManyInput }), (ids) => tx.paymentSettlement.deleteMany({ where: { id: { in: ids } } }));
  await clearEffects(tx, importId);
}

// ── The definitions ────────────────────────────────────────────────────────────────────────────

export const PAYU_TRANSACTIONS: ImportDefinition = {
  source: "payu",
  reportType: "transactions",
  label: "Transactions",
  fields: TRANSACTION_FIELDS,
  dateField: "date",
  // A payment listed on several rows is loaded together.
  groupKey: ["payu_id", "txn_id"],
  checkRecord: checkTransaction,
  normalize: loadTransactions,
  rollback: rollbackTransactions,
};

export const PAYU_REFUNDS: ImportDefinition = {
  source: "payu",
  reportType: "refunds",
  label: "Refunds",
  fields: REFUND_FIELDS,
  dateField: "date",
  checkRecord: checkRefund,
  normalize: loadRefunds,
  rollback: rollbackRefunds,
};

export const PAYU_SETTLEMENT: ImportDefinition = {
  source: "payu",
  reportType: "settlement",
  label: "Settlement",
  fields: SETTLEMENT_FIELDS,
  dateField: "settled_at",
  groupKey: ["settlement_ref"],
  normalize: loadSettlements,
  rollback: rollbackSettlements,
};
