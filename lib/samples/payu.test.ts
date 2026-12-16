import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { REFUND_HEADERS, SETTLEMENT_HEADERS, TRANSACTION_HEADERS, generatePayu, payuTruth, refundsCsv, settlementsCsv, transactionsCsv } from "./payu";
import { DEFAULT_SAMPLE, generateOrders } from "./shopify";
import { istDay } from "./time";

describe("sample PayU reports", () => {
  const { orders } = generateOrders();
  const sample = generatePayu(orders);
  const { transactions, refunds, settlements, asOf } = sample;

  it("are the same every time", () => {
    expect(transactionsCsv(generatePayu(orders).transactions)).toBe(transactionsCsv(transactions));
  });

  it("have a successful payment for the prepaid orders, the shop's own transaction id matching Shopify's payment reference", () => {
    const prepaid = orders.filter((order) => order.paymentType === "prepaid");
    const paid = transactions.filter((t) => t.orderNumber !== null);
    expect(paid.length).toBe(prepaid.length);
    expect(paid.every((t) => t.merchantTxnId === `PAYU-${t.orderNumber}`)).toBe(true);
    expect(new Set(transactions.map((t) => t.payuId)).size).toBe(transactions.length);
    expect(transactions.every((t) => /^\d{18}$/.test(t.payuId))).toBe(true);
  });

  it("show every kind of outcome, with attempts that never became an order", () => {
    for (const status of ["success", "failed", "cancelled", "pending", "chargeback"] as const) expect(transactions.some((t) => t.status === status)).toBe(true);
    expect(transactions.filter((t) => t.orderNumber === null && (t.status === "failed" || t.status === "cancelled")).length).toBeGreaterThan(20);
  });

  it("charge a fee by payment mode, with GST on it, only on payments that worked", () => {
    for (const t of transactions) {
      if (t.status === "success") {
        expect(t.fee).not.toBeNull();
        expect(Math.abs(t.tax! - t.fee! * 0.18)).toBeLessThan(0.011);
      } else if (t.status === "failed" || t.status === "cancelled") {
        expect(t.fee).toBeNull();
      }
    }
    const upi = transactions.filter((t) => t.status === "success" && t.mode === "UPI");
    const cards = transactions.filter((t) => t.status === "success" && t.mode === "Credit card");
    const rate = (rows: typeof upi) => rows.reduce((sum, t) => sum + t.fee!, 0) / rows.reduce((sum, t) => sum + t.amount, 0);
    expect(rate(cards)).toBeGreaterThan(rate(upi) * 2);
  });

  it("pay out two working days after the payment, and only what was settled by the day of the report", () => {
    const settled = transactions.filter((t) => t.status === "success" && t.settledOn);
    expect(settled.length).toBeGreaterThan(0);
    for (const t of settled) {
      expect(t.settledOn! > istDay(t.at)).toBe(true);
      expect(Math.abs(t.net! - (t.amount - t.fee! - t.tax!))).toBeLessThan(0.011);
      expect(t.utr).toBe(`PAYUUTR${t.settledOn!.replaceAll("-", "")}`);
    }
    expect(transactions.some((t) => t.status === "success" && !t.settledOn)).toBe(true);
    expect(settlements.every((s) => new Date(`${s.settledOn}T12:00:00+05:30`).getTime() <= asOf.getTime())).toBe(true);
  });

  it("have settlements that add up from the payments they cover, less the refunds made that day", () => {
    for (const s of settlements) {
      expect(Math.abs(s.net - (s.gross - s.fees - s.tax - s.refunds))).toBeLessThan(0.011);
      const covered = transactions.filter((t) => t.status === "success" && t.settledOn === s.settledOn);
      expect(s.count).toBe(covered.length);
      expect(Math.abs(s.gross - covered.reduce((sum, t) => sum + t.amount, 0))).toBeLessThan(0.011);
    }
  });

  it("refund prepaid orders Shopify shows as refunded, after the payment, for the amount Shopify shows", () => {
    expect(refunds.length).toBeGreaterThan(5);
    const byNumber = new Map(orders.map((order) => [String(order.number), order]));
    for (const r of refunds) {
      const order = byNumber.get(r.orderRef)!;
      expect(order.paymentType).toBe("prepaid");
      expect(r.amount).toBe(order.refunded);
      expect(r.at.getTime()).toBeGreaterThan(order.createdAt.getTime());
      expect(r.at.getTime()).toBeLessThanOrEqual(asOf.getTime());
    }
  });

  it("work out the truth for a period", () => {
    const october = payuTruth(sample, "2026-10-01", "2026-10-31");
    expect(october.attempts).toBe(october.success + october.failed + october.cancelled + october.pending + october.chargeback);
    expect(october.success).toBeGreaterThan(200);
    expect(Object.values(october.byMode).reduce((sum, m) => sum + m.attempts, 0)).toBe(october.attempts);
    expect(Object.values(october.byMode).reduce((sum, m) => sum + m.success, 0)).toBe(october.success);
    expect(payuTruth(sample, "2025-01-01", "2025-01-31")).toMatchObject({ attempts: 0, success: 0, successAmount: 0, refundCount: 0, settlementCount: 0 });
  });
});

describe("the sample files", () => {
  const { orders } = generateOrders({ ...DEFAULT_SAMPLE, days: 14 });
  const { transactions, refunds, settlements } = generatePayu(orders, { ...DEFAULT_SAMPLE, days: 14 });

  it("have PayU's headers and a row per record", () => {
    const rows: string[][] = parse(transactionsCsv(transactions));
    expect(rows[0]).toEqual([...TRANSACTION_HEADERS]);
    expect(rows.length - 1).toBe(transactions.length);
    expect((parse(refundsCsv(refunds)) as string[][])[0]).toEqual([...REFUND_HEADERS]);
    const settlementRows: string[][] = parse(settlementsCsv(settlements));
    expect(settlementRows[0]).toEqual([...SETTLEMENT_HEADERS]);
    expect(settlementRows.length - 1).toBe(settlements.length);
  });

  it("leave blank what a failed attempt doesn't have, and write the long ids in full", () => {
    const rows: string[][] = parse(transactionsCsv(transactions));
    const col = (name: string) => rows[0].indexOf(name);
    const failed = rows.slice(1).find((row) => row[col("Status")] === "failure")!;
    expect(failed[col("Service Fee")]).toBe("");
    expect(failed[col("Settlement Date")]).toBe("");
    expect(failed[col("Error Message")]).not.toBe("");
    expect(rows[1][col("Transaction ID")]).toMatch(/^\d{18}$/);
  });
});
