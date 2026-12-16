// GoKwik's payment reports into the app's payment tables (the gateway column says "gokwik"; the money moves through PayU, which GoKwik names as the
// provider and as the one that settles). Three reports, each optional, each safe to read again:
//   transaction report -> one row per payment attempt (success, failed, still initiated)
//   settlement report  -> what each payment cost (fee + GST) and what was paid out, by payout (UTR); creates a payment the transaction report doesn't have
//   refund report      -> one row per refund
// Nothing personal is kept: no name, phone, email or address from these reports reaches the app's payment tables.
import { parse } from "csv-parse/sync";
import type { PrismaClient } from "@/generated/prisma/client";

export const GATEWAY = "gokwik";

type Row = Record<string, string>;
const read = (csv: string): Row[] => parse(csv.replace(/^﻿/, ""), { columns: true, skip_empty_lines: true, relax_column_count: true, bom: true }) as Row[];
const text = (v: string | undefined): string | null => {
  const t = (v ?? "").trim();
  return t === "" || t === "-" || t.toLowerCase() === "na" ? null : t;
};
const money = (v: string | undefined): number | null => {
  const t = (v ?? "").trim();
  if (t === "") return null;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};
/** The order number as the app's order matching expects it: no leading #. */
const orderRef = (v: string | undefined): string | null => {
  const t = text(v);
  return t ? t.replace(/^#+/, "") : null;
};

/** "12/12/2026 09:52 AM" (day first, India time) as an instant. */
export function parseGokwikTime(value: string | undefined): Date | null {
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)\s*$/i.exec(value ?? "");
  if (!m) return null;
  let hour = Number(m[4]) % 12;
  if (m[6].toUpperCase() === "PM") hour += 12;
  const utc = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]), hour, Number(m[5])) - 330 * 60_000;
  const d = new Date(utc);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type TxnStatus = "success" | "failed" | "pending" | "cancelled" | "refunded" | "chargeback";
const STATUS: Record<string, TxnStatus> = { success: "success", initiated: "pending", pending: "pending", failed: "failed", refunded: "refunded", chargeback: "chargeback", cancelled: "cancelled" };

export type GkTransaction = { paymentId: string; merchantTxnId: string | null; orderRef: string | null; amount: number; status: TxnStatus; rawStatus: string; method: string | null; bank: string | null; failure: string | null; at: Date };
export type GkSettlementRow = { type: string; paymentId: string; orderRef: string | null; amount: number; fee: number; tax: number; debit: number; credit: number; method: string | null; at: Date | null; utr: string | null; settledAt: Date | null };
export type GkRefund = { refundId: string; paymentId: string | null; orderRef: string | null; amount: number; at: Date; status: string | null; reason: string | null };

export function parseTransactions(csv: string): { rows: GkTransaction[]; skipped: number } {
  const rows: GkTransaction[] = [];
  let skipped = 0;
  for (const r of read(csv)) {
    const paymentId = text(r["Payment ID"]);
    const amount = money(r["Amount"]);
    const at = parseGokwikTime(r["Created At"]);
    const raw = (text(r["Status"]) ?? "").toLowerCase();
    const status = STATUS[raw];
    if (!paymentId || amount === null || !at || !status) {
      skipped += 1;
      continue;
    }
    rows.push({ paymentId, merchantTxnId: text(r["Order Number"]), orderRef: orderRef(r["Platform order number"]), amount, status, rawStatus: raw, method: text(r["Payment Method"]), bank: text(r["Bank/Issuer"]), failure: text(r["Status Description"]) ?? text(r["Failure Bucket 1"]), at });
  }
  return { rows, skipped };
}

export function parseSettlements(csv: string): { rows: GkSettlementRow[]; skipped: number } {
  const rows: GkSettlementRow[] = [];
  let skipped = 0;
  for (const r of read(csv)) {
    const paymentId = text(r["Payment Id"]);
    const amount = money(r["Amount"]);
    if (!paymentId || amount === null) {
      skipped += 1;
      continue;
    }
    rows.push({
      type: text(r["Transaction Type"]) ?? "Payment",
      paymentId,
      orderRef: orderRef(r["Platform Order Id"]),
      amount,
      fee: Math.round(((money(r["Fee"]) ?? 0) + (money(r["Additional Fees"]) ?? 0)) * 100) / 100,
      tax: Math.round(((money(r["Tax"]) ?? 0) + (money(r["Additional Tax"]) ?? 0)) * 100) / 100,
      debit: money(r["Debit"]) ?? 0,
      credit: money(r["Credit"]) ?? 0,
      method: text(r["Payment Method"]),
      at: parseGokwikTime(r["Transaction Date"]),
      utr: text(r["Settlement UTR"]),
      settledAt: parseGokwikTime(r["Settlement Date"]),
    });
  }
  return { rows, skipped };
}

/**
 * The refund entries of a settlement feed (GoKwik's Settlement Details API lists refunds beside payments), as refunds. The feed names the refund by its own id,
 * so a refund also read from the Refund report under that same id is one row, not two. The amount is what was debited, else the entry's amount.
 */
export function refundsFromSettlements(rows: readonly GkSettlementRow[]): GkRefund[] {
  const out = new Map<string, GkRefund>();
  for (const r of rows) {
    if (!/refund/i.test(r.type)) continue;
    const at = r.at ?? r.settledAt;
    const amount = r.debit > 0 ? r.debit : r.amount;
    if (!at || amount <= 0) continue;
    out.set(r.paymentId, { refundId: r.paymentId, paymentId: null, orderRef: r.orderRef, amount, at, status: r.settledAt ? "Settled" : null, reason: null });
  }
  return [...out.values()];
}

export function parseRefunds(csv: string): { rows: GkRefund[]; skipped: number } {
  const rows: GkRefund[] = [];
  let skipped = 0;
  for (const r of read(csv)) {
    const refundId = text(r["Refund ID"]);
    const amount = money(r["Amount"]);
    const at = parseGokwikTime(r["Refunded At"]) ?? parseGokwikTime(r["Created At"]);
    if (!refundId || amount === null || !at) {
      skipped += 1;
      continue;
    }
    rows.push({ refundId, paymentId: text(r["Transaction Payment ID"]) ?? text(r["Payment ID"]), orderRef: orderRef(r["Platform order number"]), amount, at, status: text(r["Status"]), reason: text(r["Refund Request Description"]) });
  }
  return { rows, skipped };
}

export type PaymentsResult = { transactions: number; settledPayments: number; createdFromSettlement: number; payouts: number; refunds: number };

const chunk = <T,>(list: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export async function applyGokwikPayments(db: PrismaClient, businessId: string, input: { transactions?: GkTransaction[]; settlements?: GkSettlementRow[]; refunds?: GkRefund[] }): Promise<PaymentsResult> {
  const result: PaymentsResult = { transactions: 0, settledPayments: 0, createdFromSettlement: 0, payouts: 0, refunds: 0 };

  // 1. Payment attempts, from the transaction report. A settlement read later fills in the fee and payout.
  for (const group of chunk(input.transactions ?? [], 300)) {
    await db.$transaction(
      group.map((t) =>
        db.transaction.upsert({
          where: { businessId_gateway_gatewayTransactionId: { businessId, gateway: GATEWAY, gatewayTransactionId: t.paymentId } },
          create: { businessId, gateway: GATEWAY, gatewayTransactionId: t.paymentId, merchantTxnId: t.merchantTxnId, orderRef: t.orderRef, amount: t.amount, status: t.status, rawStatus: t.rawStatus, paymentMethod: t.method, bank: t.bank, failureReason: t.failure, transactedAt: t.at },
          update: { merchantTxnId: t.merchantTxnId, orderRef: t.orderRef, amount: t.amount, status: t.status, rawStatus: t.rawStatus, paymentMethod: t.method, bank: t.bank, failureReason: t.failure, transactedAt: t.at },
        }),
      ),
    );
    result.transactions += group.length;
  }

  // 2. What each payment cost and when it was paid out, from the settlement report.
  const payments = (input.settlements ?? []).filter((s) => s.type.toLowerCase() === "payment");
  const existing = new Set((await db.transaction.findMany({ where: { businessId, gateway: GATEWAY, gatewayTransactionId: { in: payments.map((p) => p.paymentId) } }, select: { gatewayTransactionId: true } })).map((t) => t.gatewayTransactionId));
  for (const group of chunk(payments, 300)) {
    await db.$transaction(
      group.map((p) => {
        const data = { gatewayFee: p.fee, gatewayTax: p.tax, settlementAmount: p.credit, settledAt: p.settledAt, settlementRef: p.utr };
        if (existing.has(p.paymentId)) return db.transaction.update({ where: { businessId_gateway_gatewayTransactionId: { businessId, gateway: GATEWAY, gatewayTransactionId: p.paymentId } }, data });
        result.createdFromSettlement += 1;
        // A payment only the settlement report knows: it was paid out, so it succeeded.
        return db.transaction.create({ data: { businessId, gateway: GATEWAY, gatewayTransactionId: p.paymentId, orderRef: p.orderRef, amount: p.amount, status: "success", rawStatus: "settled", paymentMethod: p.method, transactedAt: p.at ?? p.settledAt ?? new Date(), ...data } });
      }),
    );
    result.settledPayments += group.length;
  }

  // 3. The payouts: one row per bank reference.
  const byUtr = new Map<string, { settledAt: Date; gross: number; fees: number; tax: number; credit: number; debit: number; count: number }>();
  for (const s of input.settlements ?? []) {
    if (!s.utr || !s.settledAt) continue;
    const g = byUtr.get(s.utr) ?? { settledAt: s.settledAt, gross: 0, fees: 0, tax: 0, credit: 0, debit: 0, count: 0 };
    if (s.type.toLowerCase() === "payment") {
      g.gross += s.amount;
      g.count += 1;
    }
    g.fees += s.fee;
    g.tax += s.tax;
    g.credit += s.credit;
    g.debit += s.debit;
    byUtr.set(s.utr, g);
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  await db.$transaction(
    [...byUtr].map(([utr, g]) =>
      db.paymentSettlement.upsert({
        where: { businessId_gateway_settlementKey: { businessId, gateway: GATEWAY, settlementKey: utr } },
        create: { businessId, gateway: GATEWAY, settlementKey: utr, settledAt: g.settledAt, grossAmount: r2(g.gross), fees: r2(g.fees), tax: r2(g.tax), refundsAdjusted: r2(g.debit), netAmount: r2(g.credit - g.debit), transactionCount: g.count, rawStatus: "settled" },
        update: { settledAt: g.settledAt, grossAmount: r2(g.gross), fees: r2(g.fees), tax: r2(g.tax), refundsAdjusted: r2(g.debit), netAmount: r2(g.credit - g.debit), transactionCount: g.count },
      }),
    ),
  );
  result.payouts = byUtr.size;

  // 4. Refunds.
  for (const group of chunk(input.refunds ?? [], 300)) {
    await db.$transaction(
      group.map((f) =>
        db.paymentRefund.upsert({
          where: { businessId_gateway_refundKey: { businessId, gateway: GATEWAY, refundKey: f.refundId } },
          create: { businessId, gateway: GATEWAY, refundKey: f.refundId, gatewayTransactionId: f.paymentId, orderRef: f.orderRef, amount: f.amount, refundedAt: f.at, rawStatus: f.status, reason: f.reason },
          update: { gatewayTransactionId: f.paymentId, orderRef: f.orderRef, amount: f.amount, refundedAt: f.at, rawStatus: f.status, reason: f.reason },
        }),
      ),
    );
    result.refunds += group.length;
  }
  return result;
}
