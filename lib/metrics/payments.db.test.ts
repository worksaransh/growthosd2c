// Loads a sample Shopify export and the matching PayU reports through the real pipeline, then asks the payment metrics for
// several periods and compares every figure with totals worked out independently from the generated records.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatePayu, payuTruth, refundsCsv, settlementsCsv, transactionsCsv } from "@/lib/samples/payu";
import { toCsv } from "@/lib/samples/csv";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { failureReasons, gatewayRefundSummary, paymentCoverage, paymentList, paymentReports, paymentSummary, paymentsBy, paymentsByDay, refundList, refundsByDay, settlementList, settlementSummary } from "./payments";
import { windowOf } from "./period";

const TZ = "Asia/Kolkata";
const { orders } = generateOrders();
const sample = generatePayu(orders);
const days = sample.transactions.map((t) => istDay(t.at)).sort();
const FIRST = days[0];
const LAST = days.at(-1)!;

const PERIODS = [
  ["the whole sample", FIRST, "2026-12-31"],
  ["October", "2026-10-01", "2026-10-31"],
  ["September", "2026-09-01", "2026-09-30"],
  ["a single day", "2026-10-15", "2026-10-15"],
  ["a week", "2026-10-05", "2026-10-11"],
  ["the last days, whose payments are still unsettled", "2026-10-27", "2026-11-05"],
  ["a range after the data ends", "2026-12-01", "2026-12-31"],
] as const;

describe("payment metrics, against the database", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("payment-metrics");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(sample.transactions) });
    await importFile(tenant, { source: "payu", reportType: "refunds", fileName: "SAMPLE-payu-refunds.csv", content: refundsCsv(sample.refunds) });
    await importFile(tenant, { source: "payu", reportType: "settlement", fileName: "SAMPLE-payu-settlement.csv", content: settlementsCsv(sample.settlements) });
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  describe.each(PERIODS)("%s", (_name, from, to) => {
    const w = windowOf({ from, to }, TZ);
    const truth = payuTruth(sample, from, to);

    it("matches the independently computed summary", async () => {
      const got = await paymentSummary(tenant.businessId, w);
      expect(got).toMatchObject({ attempts: truth.attempts, success: truth.success, failed: truth.failed, cancelled: truth.cancelled, pending: truth.pending, chargeback: truth.chargeback });
      expect(got.successAmount).toBeCloseTo(truth.successAmount, 2);
      expect(got.failedAmount).toBeCloseTo(truth.failedAmount, 2);
      expect(got.fees).toBeCloseTo(truth.fees, 2);
      expect(got.tax).toBeCloseTo(truth.tax, 2);
      expect(got.successWithFee).toBe(truth.feeCount);
      expect(got.awaitingCount).toBe(truth.awaitingSettlement);
      expect(got.awaitingAmount).toBeCloseTo(truth.awaitingAmount, 2);
      expect(got.settledCount).toBe(truth.success - truth.awaitingSettlement);
    });

    it("ties every successful payment to its Shopify order, by the order number or by the payment reference", async () => {
      const got = await paymentSummary(tenant.businessId, w);
      expect(got.matchedSuccess).toBe(truth.success);
    });

    it("splits by payment mode without losing or inventing a payment", async () => {
      const modes = await paymentsBy(tenant.businessId, w, "mode");
      expect(modes.reduce((sum, row) => sum + row.attempts, 0)).toBe(truth.attempts);
      for (const row of modes) {
        const expected = truth.byMode[row.key];
        expect(expected, `mode ${row.key}`).toBeDefined();
        expect(row.attempts).toBe(expected.attempts);
        expect(row.success).toBe(expected.success);
        expect(row.successAmount).toBeCloseTo(expected.amount, 2);
        expect(row.fees).toBeCloseTo(expected.fees, 2);
      }
    });

    it("adds up day by day, with no gaps in the days", async () => {
      const daily = await paymentsByDay(tenant.businessId, w, { from, to }, TZ);
      const expectedDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
      expect(daily).toHaveLength(expectedDays);
      expect(daily.reduce((sum, day) => sum + day.attempts, 0)).toBe(truth.attempts);
      expect(daily.reduce((sum, day) => sum + day.successAmount, 0)).toBeCloseTo(truth.successAmount, 1);
    });

    it("lists the payments, and the reasons the failed ones gave", async () => {
      expect(await paymentList(tenant.businessId, w, { limit: 100_000 })).toHaveLength(truth.attempts);
      const reasons = await failureReasons(tenant.businessId, w);
      expect(reasons.reduce((sum, row) => sum + row.attempts, 0)).toBe(truth.failed);
    });

    it("counts the refunds made in the period, and the payouts settled in it", async () => {
      const refunds = await gatewayRefundSummary(tenant.businessId, w);
      expect(refunds.count).toBe(truth.refundCount);
      expect(refunds.amount).toBeCloseTo(truth.refundAmount, 2);
      const daily = await refundsByDay(tenant.businessId, w, { from, to }, TZ);
      expect(daily.reduce((sum, day) => sum + day.count, 0)).toBe(truth.refundCount);
      expect(await refundList(tenant.businessId, w, { limit: 100_000 })).toHaveLength(truth.refundCount);

      const settled = await settlementSummary(tenant.businessId, w);
      expect(settled.count).toBe(truth.settlementCount);
      expect(settled.gross).toBeCloseTo(truth.settledGross, 2);
      expect(settled.fees).toBeCloseTo(truth.settledFees, 2);
      expect(settled.tax).toBeCloseTo(truth.settledTax, 2);
      expect(settled.net).toBeCloseTo(truth.settledNet, 2);
      expect(await settlementList(tenant.businessId, w, { limit: 100_000 })).toHaveLength(truth.settlementCount);
    });
  });

  it("knows which days it has payments for, and which other reports are in", async () => {
    expect(await paymentCoverage(tenant.businessId, TZ)).toEqual({ from: FIRST, to: LAST, gaps: [] });
    expect(await paymentReports(tenant.businessId)).toEqual({ refunds: true, settlements: true });
  });

  it("knows when a business has no payments at all", async () => {
    const other = await createTenant("payments-empty");
    try {
      expect(await paymentCoverage(other.businessId, TZ)).toBeNull();
      expect(await paymentReports(other.businessId)).toEqual({ refunds: false, settlements: false });
      expect(await paymentSummary(other.businessId, windowOf({ from: FIRST, to: LAST }, TZ))).toMatchObject({ attempts: 0, successAmount: 0, fees: 0 });
    } finally {
      await other.dispose();
    }
  });
});

describe("payment metrics, when the gateway's report leaves things out", () => {
  let tenant: Tenant;
  const some = sample.transactions.filter((t) => t.status === "success").slice(0, 60);

  beforeAll(async () => {
    tenant = await createTenant("payments-thin");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    // A thin report: no fee, no GST, no settlement, no order number. Only the id, the date, the amount and the status.
    const stamp = (t: (typeof some)[number]) => new Date(t.at.getTime() + 330 * 60_000).toISOString().replace("T", " ").slice(0, 19);
    const rows = some.map((t) => [t.payuId, stamp(t), t.amount.toFixed(2), "success"]);
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-thin.csv", content: toCsv(["Transaction ID", "Transaction Date", "Amount", "Status"], rows) });
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("doesn't turn a missing fee into zero: no fee is reported, and none is added up", async () => {
    const got = await paymentSummary(tenant.businessId, windowOf({ from: FIRST, to: "2026-12-31" }, TZ));
    expect(got.success).toBe(60);
    expect(got.successWithFee).toBe(0);
    expect(got.fees).toBe(0);
  });

  it("can't tie these payments to an order when the report names none and carries no payment reference", async () => {
    const got = await paymentSummary(tenant.businessId, windowOf({ from: FIRST, to: "2026-12-31" }, TZ));
    expect(got.matchedSuccess).toBe(0);
  });

  it("says no refund or settlement report has been imported", async () => {
    expect(await paymentReports(tenant.businessId)).toEqual({ refunds: false, settlements: false });
  });
});
