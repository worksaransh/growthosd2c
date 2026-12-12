// GoKwik's payment reports against the real database: parsing, the fee and payout joined onto the payment, a payment only the settlement knows, payouts by
// bank reference, refunds, safe to read twice, order matching, and brands kept apart.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { paymentSummary } from "@/lib/metrics/payments";
import { windowOf } from "@/lib/metrics/period";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { applyGokwikPayments, parseGokwikTime, parseRefunds, parseSettlements, parseTransactions } from "./gokwik";

let a: Tenant, b: Tenant;
const TXN = "S.no,Payment ID,Order Number,Phone,Payment Method,Status,Amount,Created At,Platform order number,Bank/Issuer,Status Description\n" +
  "1,PAY1,KWIKAAA,999,upi,success,1000.00,10/11/2026 10:00 AM,#3001,HDFC,\n" +
  "2,PAY2,KWIKBBB,999,cc,failed,500.00,10/11/2026 11:00 AM,#3002,ICICI,Bank declined\n" +
  "3,PAY3,KWIKCCC,999,upi,initiated,300.00,11/11/2026 09:00 PM,,,\n";
const SET = "S. No.,Transaction Type,Payment Id,Amount,Tax,Fee,Additional Fees,Additional Tax,Debit,Credit,Payment Method,Transaction Date,Platform Order Id,Settlement UTR,Settlement Date\n" +
  "1,Payment,PAY1,1000.0000,0.0000,0.0000,15.0000,2.7000,0.0000,982.3000,upi,10/11/2026 10:00 AM,#3001,UTR1,12/11/2026 05:30 AM\n" +
  "2,Payment,PAY9,200.0000,0.0000,4.0000,0.0000,0.0000,0.0000,196.0000,cc,10/11/2026 12:00 PM,#3009,UTR1,12/11/2026 05:30 AM\n" +
  "3,Refund,PAY1,100.0000,0.0000,0.0000,0.0000,0.0000,100.0000,0.0000,upi,11/11/2026 10:00 AM,#3001,UTR1,12/11/2026 05:30 AM\n";
const REF = "S.no,Order Number,Payment ID,Platform order number,Refund ID,Amount,Created At,Status,Transaction Payment ID,Refund Request Description,Customer Name\n" +
  "1,KWIKAAA,RPAY,#3001,REF1,100.00,11/11/2026 10:00 AM,Completed,PAY1,Order canceled,Asha Rao\n";

beforeAll(async () => {
  a = await createTenant("gk-pay-a");
  b = await createTenant("gk-pay-b");
  await db.order.create({ data: { businessId: a.businessId, shopifyOrderId: "5001", orderNumber: "#3001", orderDate: new Date("2026-11-10T04:00:00Z"), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: 1000, total: 1000 } });
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

describe("parsing", () => {
  it("reads a day-first India time as the right instant", () => {
    expect(parseGokwikTime("10/11/2026 10:00 AM")?.toISOString()).toBe("2026-11-10T04:30:00.000Z");
    expect(parseGokwikTime("11/11/2026 09:00 PM")?.toISOString()).toBe("2026-11-11T15:30:00.000Z");
    expect(parseGokwikTime("not a time")).toBeNull();
  });
  it("maps statuses, strips the # from an order number and keeps nothing personal", () => {
    const { rows } = parseTransactions(TXN);
    expect(rows.map((r) => [r.status, r.orderRef])).toEqual([["success", "3001"], ["failed", "3002"], ["pending", null]]);
    expect(JSON.stringify(parseRefunds(REF).rows)).not.toContain("Asha");
  });
  it("adds the fee and the additional fee, and the GST on both", () => {
    const [first] = parseSettlements(SET).rows;
    expect([first.fee, first.tax, first.credit]).toEqual([15, 2.7, 982.3]);
  });
});

describe("applyGokwikPayments", () => {
  const all = () => ({ transactions: parseTransactions(TXN).rows, settlements: parseSettlements(SET).rows, refunds: parseRefunds(REF).rows });

  it("loads payments, puts the fee and payout on the payment, and creates one only the settlement knows", async () => {
    const r = await applyGokwikPayments(db, a.businessId, all());
    expect(r).toMatchObject({ transactions: 3, settledPayments: 2, createdFromSettlement: 1, payouts: 1, refunds: 1 });
    const pay1 = await db.transaction.findFirstOrThrow({ where: { businessId: a.businessId, gatewayTransactionId: "PAY1" } });
    expect([Number(pay1.gatewayFee), Number(pay1.gatewayTax), Number(pay1.settlementAmount), pay1.settlementRef]).toEqual([15, 2.7, 982.3, "UTR1"]);
    const pay9 = await db.transaction.findFirstOrThrow({ where: { businessId: a.businessId, gatewayTransactionId: "PAY9" } });
    expect([pay9.status, Number(pay9.gatewayFee)]).toEqual(["success", 4]);
  });

  it("totals a payout by bank reference, with the refund taken off", async () => {
    const s = await db.paymentSettlement.findFirstOrThrow({ where: { businessId: a.businessId, settlementKey: "UTR1" } });
    expect([Number(s.grossAmount), Number(s.fees), Number(s.tax), Number(s.netAmount), s.transactionCount]).toEqual([1200, 19, 2.7, 1078.3, 2]);
  });

  it("is safe to read again: nothing is added twice", async () => {
    await applyGokwikPayments(db, a.businessId, all());
    expect(await db.transaction.count({ where: { businessId: a.businessId } })).toBe(4);
    expect(await db.paymentRefund.count({ where: { businessId: a.businessId } })).toBe(1);
    expect(await db.paymentSettlement.count({ where: { businessId: a.businessId } })).toBe(1);
  });

  it("ties a payment to its Shopify order through the order number, and the payments figures see the gateway fee", async () => {
    const w = windowOf({ from: "2026-11-01", to: "2026-11-30" }, "Asia/Kolkata");
    const s = await paymentSummary(a.businessId, w);
    expect(s.success).toBe(2);
    expect(s.fees).toBe(19);
    expect(s.matchedSuccess).toBe(1);
  });

  it("keeps one brand's payments out of another's", async () => {
    expect(await db.transaction.count({ where: { businessId: b.businessId } })).toBe(0);
  });
});
