// Pushes sample PayU reports through the real import pipeline into throwaway businesses and checks what landed against
// figures computed straight from the generated records, then that updates and rollbacks behave.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { generatePayu, payuTruth, refundsCsv, settlementsCsv, transactionsCsv, type SampleTransaction } from "@/lib/samples/payu";
import { generateOrders } from "@/lib/samples/shopify";
import { toCsv } from "@/lib/samples/csv";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, rollback, type PipelineResult, type Tenant } from "@/tests/db/harness";

const { orders } = generateOrders();
const sample = generatePayu(orders);
const { transactions, refunds, settlements } = sample;
const TXN = { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv" } as const;

async function txnTotals(businessId: string) {
  const [row] = await db.$queryRaw<{ n: number; success: number; amount: number; fee: number; tax: number; settled: number }[]>`
    SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE status = 'success')::int AS success,
           COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0)::float8 AS amount,
           COALESCE(SUM(gateway_fee) FILTER (WHERE status = 'success'), 0)::float8 AS fee, COALESCE(SUM(gateway_tax) FILTER (WHERE status = 'success'), 0)::float8 AS tax,
           COUNT(*) FILTER (WHERE settled_at IS NOT NULL)::int AS settled
    FROM transactions WHERE business_id = ${businessId}`;
  return row;
}
const everything = (businessId: string) => db.transaction.findMany({ where: { businessId }, orderBy: { gatewayTransactionId: "asc" } });

describe("PayU transactions importer, against the database", () => {
  let tenant: Tenant;
  let first: PipelineResult;
  const content = transactionsCsv(transactions);

  beforeAll(async () => {
    tenant = await createTenant("payu-transactions");
    first = await importFile(tenant, { ...TXN, content });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("loads every payment attempt as created, with no order to match any of them to", () => {
    expect(first.summary.validRows).toBe(transactions.length);
    expect(first.summary.invalidRows).toBe(0);
    expect(first.summary.imported).toMatchObject({ created: transactions.length, updated: 0, skipped: 0 });
    expect(first.summary.imported?.problems).toBeUndefined();
  });

  it("reads every status the sample prints the way it means it", async () => {
    const stored = new Map((await everything(tenant.businessId)).map((row) => [row.merchantTxnId, row.status]));
    const wrong = transactions.filter((t) => stored.get(t.merchantTxnId) !== t.status).map((t) => `${t.merchantTxnId}: "${t.rawStatus}" stored as ${stored.get(t.merchantTxnId)}, expected ${t.status}`);
    expect(wrong).toEqual([]);
  });

  it("keeps the money exact: amounts, fees and the GST on them", async () => {
    const t = await txnTotals(tenant.businessId);
    const truth = payuTruth(sample, "2026-08-01", "2026-12-31");
    expect(t.n).toBe(transactions.length);
    expect(t.success).toBe(truth.success);
    expect(t.amount).toBeCloseTo(truth.successAmount, 2);
    expect(t.fee).toBeCloseTo(truth.fees, 2);
    expect(t.tax).toBeCloseTo(truth.tax, 2);
    expect(t.settled).toBe(transactions.filter((x) => x.settledOn).length);
  });

  it("stores one payment's fields in full, in the right day", async () => {
    const sampleTxn = transactions.find((x) => x.status === "success" && x.settledOn && x.orderRef)!;
    const row = await db.transaction.findFirstOrThrow({ where: { businessId: tenant.businessId, gatewayTransactionId: sampleTxn.payuId } });
    expect(row.merchantTxnId).toBe(sampleTxn.merchantTxnId);
    expect(row.orderRef).toBe(sampleTxn.orderRef);
    expect(row.transactedAt.toISOString()).toBe(sampleTxn.at.toISOString());
    expect(Number(row.amount)).toBe(sampleTxn.amount);
    expect(row.paymentMethod).toBe(sampleTxn.mode);
    expect(row.bank).toBe(sampleTxn.bank);
    expect(Number(row.settlementAmount)).toBeCloseTo(sampleTxn.net!, 2);
    expect(row.settledAt ? istDay(row.settledAt) : null).toBe(sampleTxn.settledOn);
    expect(row.settlementRef).toBe(sampleTxn.utr);
    expect(row.customerEmail).toBe(sampleTxn.email);
  });

  it("keeps a fee the report left blank as 'not reported', never zero, and a failure's reason", async () => {
    const failed = transactions.find((x) => x.status === "failed" && x.error)!;
    const row = await db.transaction.findFirstOrThrow({ where: { businessId: tenant.businessId, gatewayTransactionId: failed.payuId } });
    expect(row.gatewayFee).toBeNull();
    expect(row.gatewayTax).toBeNull();
    expect(row.failureReason).toBe(failed.error);
  });

  it("records the import's date range and marks PayU as having data", async () => {
    const row = await db.import.findUniqueOrThrow({ where: { id: first.importId }, include: { dataSource: true } });
    expect(row.status).toBe("complete");
    const days = transactions.map((x) => istDay(x.at)).sort();
    expect(row.dateRangeStart?.toISOString().slice(0, 10)).toBe(days[0]);
    expect(row.dateRangeEnd?.toISOString().slice(0, 10)).toBe(days.at(-1));
    expect(row.dataSource.lastImportAt).not.toBeNull();
  });

  describe("importing again", () => {
    // The same report later: the payments that were pending have resolved, and two have been charged back.
    const pending = transactions.filter((x) => x.status === "pending");
    const later: SampleTransaction[] = transactions.map((x) => (pending.includes(x) ? { ...x, status: "success", rawStatus: "success", fee: 1, tax: 0.18 } : x));
    let before: Awaited<ReturnType<typeof everything>>;
    let second: PipelineResult;

    it("skip_existing leaves every payment alone", async () => {
      before = await everything(tenant.businessId);
      const skipped = await importFile(tenant, { ...TXN, fileName: "SAMPLE-skip.csv", content: transactionsCsv(later), strategy: "skip_existing" });
      expect(skipped.summary.imported).toMatchObject({ created: 0, updated: 0, skipped: transactions.length });
      expect(await everything(tenant.businessId)).toEqual(before);
    });

    it("update_existing resolves the pending payments in place, without duplicates", async () => {
      second = await importFile(tenant, { ...TXN, fileName: "SAMPLE-later.csv", content: transactionsCsv(later), strategy: "update_existing" });
      expect(second.summary.imported).toMatchObject({ created: 0, updated: transactions.length });
      expect((await txnTotals(tenant.businessId)).n).toBe(transactions.length);
      const row = await db.transaction.findFirstOrThrow({ where: { businessId: tenant.businessId, gatewayTransactionId: pending[0].payuId } });
      expect(row.status).toBe("success");
      expect(Number(row.gatewayFee)).toBe(1);
    });

    it("a thinner report doesn't wipe what an earlier one gave", async () => {
      const target = transactions.find((x) => x.status === "success" && x.settledOn && x.fee)!;
      const thin = toCsv(["Transaction ID", "Transaction Date", "Amount", "Status"], [[target.payuId, stampOf(target), target.amount.toFixed(2), "success"]]);
      const thinImport = await importFile(tenant, { ...TXN, fileName: "SAMPLE-thin.csv", content: thin, strategy: "update_existing" });
      const row = await db.transaction.findFirstOrThrow({ where: { businessId: tenant.businessId, gatewayTransactionId: target.payuId } });
      expect(Number(row.gatewayFee)).toBeCloseTo(target.fee!, 2);
      expect(row.settlementRef).toBe(target.utr);
      expect(row.paymentMethod).toBe(target.mode);
      await rollback(tenant, thinImport.importId);
    });

    it("rolling the update back puts every payment exactly as it was", async () => {
      await rollback(tenant, second.importId);
      expect(await everything(tenant.businessId)).toEqual(before);
      expect(await db.importEffect.count({ where: { importId: second.importId } })).toBe(0);
    });
  });

  it("rolling the first import back removes every payment it created", async () => {
    await rollback(tenant, first.importId);
    expect(await txnTotals(tenant.businessId)).toMatchObject({ n: 0 });
    expect((await db.import.findUniqueOrThrow({ where: { id: first.importId } })).status).toBe("rolled_back");
  });
});

/** "2026-10-01 10:00:00" in India time, as the report prints it. */
function stampOf(t: SampleTransaction): string {
  const local = new Date(t.at.getTime() + 330 * 60_000).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 19)}`;
}

describe("PayU refunds and settlements, against the database", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("payu-refunds-settlements");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("loads the refund report, keeping each refund's amount and day", async () => {
    const result = await importFile(tenant, { source: "payu", reportType: "refunds", fileName: "SAMPLE-payu-refunds.csv", content: refundsCsv(refunds) });
    expect(result.summary.imported).toMatchObject({ created: refunds.length, updated: 0, skipped: 0 });
    const [row] = await db.$queryRaw<{ n: number; amount: number }[]>`SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0)::float8 AS amount FROM payment_refunds WHERE business_id = ${tenant.businessId}`;
    expect(row.n).toBe(refunds.length);
    expect(row.amount).toBeCloseTo(payuTruth(sample, "2026-08-01", "2026-12-31").refundAmount, 2);
    const one = await db.paymentRefund.findFirstOrThrow({ where: { businessId: tenant.businessId, refundKey: refunds[0].refundId } });
    expect(one.gatewayTransactionId).toBe(refunds[0].payuId);
    expect(one.merchantTxnId).toBe(refunds[0].merchantTxnId);
    expect(istDay(one.refundedAt)).toBe(istDay(refunds[0].at));
    await rollback(tenant, result.importId);
    expect(await db.paymentRefund.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });

  it("knows a refund by its payment, amount and day when the report gives no refund id", async () => {
    const header = ["Transaction ID", "Refund Amount", "Refund Date"];
    const rows = [["403993715527312345", "250.00", "2026-10-08 12:00:00"], ["403993715527312345", "250.00", "2026-10-08 15:00:00"], ["403993715527312345", "100.00", "2026-10-08 12:00:00"]];
    const result = await importFile(tenant, { source: "payu", reportType: "refunds", fileName: "SAMPLE-payu-refunds-noid.csv", content: toCsv(header, rows) });
    expect(result.summary.imported).toMatchObject({ created: 2 }); // the first two are the same refund twice
    await rollback(tenant, result.importId);
  });

  it("loads the settlement report, and the payouts add up", async () => {
    const result = await importFile(tenant, { source: "payu", reportType: "settlement", fileName: "SAMPLE-payu-settlement.csv", content: settlementsCsv(settlements) });
    expect(result.summary.imported).toMatchObject({ created: settlements.length });
    const [row] = await db.$queryRaw<{ n: number; gross: number; fees: number; tax: number; net: number }[]>`
      SELECT COUNT(*)::int AS n, SUM(gross_amount)::float8 AS gross, SUM(fees)::float8 AS fees, SUM(tax)::float8 AS tax, SUM(net_amount)::float8 AS net FROM payment_settlements WHERE business_id = ${tenant.businessId}`;
    const truth = payuTruth(sample, "2026-08-01", "2026-12-31");
    expect(row.n).toBe(truth.settlementCount);
    expect(row.gross).toBeCloseTo(truth.settledGross, 2);
    expect(row.fees).toBeCloseTo(truth.settledFees, 2);
    expect(row.tax).toBeCloseTo(truth.settledTax, 2);
    expect(row.net).toBeCloseTo(truth.settledNet, 2);
    await rollback(tenant, result.importId);
    expect(await db.paymentSettlement.count({ where: { businessId: tenant.businessId } })).toBe(0);
  });
});

describe("files the PayU importer has to be careful with", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("payu-careful");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  const header = ["Transaction ID", "Merchant Transaction ID", "Transaction Date", "Amount", "Status", "Service Fee"];

  it("rejects an id that Excel has shortened to scientific notation, and loads nothing for it", async () => {
    const result = await importFile(tenant, { ...TXN, fileName: "SAMPLE-excel.csv", content: toCsv(header, [["4.03994E+17", "PAYU-1", "2026-10-01 10:00:00", "100.00", "success", "2.00"]]), validateOnly: true });
    expect(result.summary.validRows).toBe(0);
    expect(result.summary.invalidRows).toBe(1);
    expect(result.summary.issues.map((issue) => issue.code)).toContain("id_shortened");
  });

  it("makes one payment of the several rows a report may give it", async () => {
    const rows = [
      ["403993715527312001", "PAYU-9", "2026-10-01 10:00:00", "100.00", "pending", ""],
      ["403993715527312001", "PAYU-9", "2026-10-01 10:00:00", "100.00", "success", "2.00"],
    ];
    const result = await importFile(tenant, { ...TXN, fileName: "SAMPLE-rows.csv", content: toCsv(header, rows) });
    expect(result.summary.imported).toMatchObject({ created: 1 });
    await rollback(tenant, result.importId);
  });

  it("treats a payment loaded under the merchant's id and again under PayU's id as one payment", async () => {
    const byMerchant = await importFile(tenant, { ...TXN, fileName: "SAMPLE-merchant.csv", content: toCsv(["Merchant Transaction ID", "Transaction Date", "Amount", "Status"], [["PAYU-77", "2026-10-02 09:00:00", "300.00", "success"]]) });
    expect(byMerchant.summary.imported).toMatchObject({ created: 1 });
    const byPayu = await importFile(tenant, { ...TXN, fileName: "SAMPLE-payu.csv", content: toCsv(header, [["403993715527312077", "PAYU-77", "2026-10-02 09:00:00", "300.00", "success", "6.00"]]), strategy: "update_existing" });
    expect(byPayu.summary.imported).toMatchObject({ created: 0, updated: 1 });
    expect(await db.transaction.count({ where: { businessId: tenant.businessId } })).toBe(1);
    const row = await db.transaction.findFirstOrThrow({ where: { businessId: tenant.businessId } });
    expect(row.gatewayTransactionId).toBe("PAYU-77"); // a stored id is never rewritten: rollback stays exact
    expect(Number(row.gatewayFee)).toBe(6);
    await rollback(tenant, byPayu.importId);
    await rollback(tenant, byMerchant.importId);
  });

  it("keeps payments of one business apart from another's, even with the same ids", async () => {
    const other = await createTenant("payu-other");
    try {
      const content = toCsv(header, [["403993715527312555", "PAYU-5", "2026-10-01 10:00:00", "100.00", "success", "2.00"]]);
      const mine = await importFile(tenant, { ...TXN, fileName: "SAMPLE-mine.csv", content });
      const theirs = await importFile(other, { ...TXN, fileName: "SAMPLE-theirs.csv", content });
      expect(mine.summary.imported).toMatchObject({ created: 1 });
      expect(theirs.summary.imported).toMatchObject({ created: 1 });
      await rollback(tenant, mine.importId);
      expect((await txnTotals(other.businessId)).n).toBe(1);
    } finally {
      await other.dispose();
    }
  });
});
