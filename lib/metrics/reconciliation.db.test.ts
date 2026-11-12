// Loads the sample orders, parcels and payments through the real pipeline and checks every count of the reconciliation against what the
// generated records say, then makes each kind of disagreement on purpose (a payment for a cancelled order, a double payment, a parcel
// for an order Shopify never sent, ...) and checks it is found, once, and nowhere else.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { generatePayu, transactionsCsv } from "@/lib/samples/payu";
import { generateShipments, prozoCsv } from "@/lib/samples/prozo";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { windowOf } from "./period";
import { GAP_KINDS, reconciliationGaps, reconciliationSummary, type GapKind } from "./reconciliation";

const TZ = "Asia/Kolkata";
const { orders } = generateOrders();
const { shipments } = generateShipments(orders);
const { transactions } = generatePayu(orders);
const refOf = (ref: string) => ref.replace(/^#+/, "").trim().toLowerCase();

const PERIODS = [
  ["the whole sample", "2026-08-01", "2026-12-31"],
  ["October", "2026-10-01", "2026-10-31"],
  ["a single day", "2026-10-15", "2026-10-15"],
  ["a range after the data ends", "2026-12-01", "2026-12-31"],
] as const;

/** What the generated records say, worked out the long way. */
function truth(from: string, to: string) {
  const inOrders = orders.filter((order) => istDay(order.createdAt) >= from && istDay(order.createdAt) <= to);
  const stood = inOrders.filter((order) => !order.cancelledAt);
  const liveParcels = (number: number) => shipments.filter((parcel) => refOf(parcel.orderRef) === String(number) && parcel.status !== "cancelled");
  const payments = (number: number) => transactions.filter((txn) => txn.status === "success" && txn.orderNumber === number);
  const numbers = new Set(orders.map((order) => String(order.number)));
  return {
    placed: inOrders.length,
    stood: stood.length,
    cancelled: inOrders.length - stood.length,
    prepaid: stood.filter((order) => order.paymentType === "prepaid").length,
    cod: stood.filter((order) => order.paymentType === "cod").length,
    withParcel: stood.filter((order) => liveParcels(order.number).length > 0).length,
    withPayment: stood.filter((order) => payments(order.number).length > 0).length,
    noParcel: stood.filter((order) => liveParcels(order.number).length === 0),
    noPayment: stood.filter((order) => order.paymentType === "prepaid" && payments(order.number).length === 0),
    cancelledPaid: inOrders.filter((order) => order.cancelledAt && payments(order.number).length > 0 && order.refunded < payments(order.number).reduce((sum, txn) => sum + txn.amount, 0) - 1),
    cancelledShipped: inOrders.filter((order) => order.cancelledAt && liveParcels(order.number).length > 0),
    pickedUp: shipments.filter((parcel) => istDay(parcel.shippedAt) >= from && istDay(parcel.shippedAt) <= to).length,
    parcelOrphans: shipments.filter((parcel) => istDay(parcel.shippedAt) >= from && istDay(parcel.shippedAt) <= to && !numbers.has(refOf(parcel.orderRef))).length,
    successful: transactions.filter((txn) => txn.status === "success" && istDay(txn.at) >= from && istDay(txn.at) <= to).length,
  };
}

describe("reconciliation, against the database", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("reconciliation");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(transactions) });
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  describe.each(PERIODS)("%s", (_name, from, to) => {
    const w = windowOf({ from, to }, TZ);

    it("counts the orders, the parcels and the payments as the generated records say", async () => {
      const got = await reconciliationSummary(tenant.businessId, w);
      const want = truth(from, to);
      expect(got.orders).toMatchObject({ placed: want.placed, stood: want.stood, cancelled: want.cancelled, prepaid: want.prepaid, cod: want.cod });
      expect(got.withParcel).toBe(want.withParcel);
      expect(got.withPayment).toBe(want.withPayment);
      expect(got.parcels).toEqual({ pickedUp: want.pickedUp, unmatched: want.parcelOrphans });
      expect(got.payments.successful).toBe(want.successful);
    });

    it("finds the orders with no parcel, and the prepaid orders with no payment, exactly", async () => {
      const got = await reconciliationSummary(tenant.businessId, w);
      const want = truth(from, to);
      expect(got.gaps.order_no_parcel.count).toBe(want.noParcel.length);
      expect(got.gaps.order_no_parcel.amount).toBeCloseTo(want.noParcel.reduce((sum, order) => sum + order.total, 0), 1);
      expect(got.gaps.order_no_payment.count).toBe(want.noPayment.length);
      const rows = await reconciliationGaps(tenant.businessId, w, "order_no_parcel", 100_000);
      expect(rows.map((row) => row.ref.replace(/^#/, "")).sort()).toEqual(want.noParcel.map((order) => String(order.number)).sort());
    });

    it("finds cancelled orders that were paid or shipped", async () => {
      const got = await reconciliationSummary(tenant.businessId, w);
      const want = truth(from, to);
      expect(got.gaps.cancelled_but_paid.count).toBe(want.cancelledPaid.length);
      expect(got.gaps.cancelled_but_shipped.count).toBe(want.cancelledShipped.length);
    });

    it("lists the rows behind every count it gives", async () => {
      const got = await reconciliationSummary(tenant.businessId, w);
      for (const kind of GAP_KINDS) {
        const rows = await reconciliationGaps(tenant.businessId, w, kind, 100_000);
        expect(rows.length, kind).toBe(got.gaps[kind].count);
        for (const row of rows) {
          expect(row.kind).toBe(kind);
          expect(row.detail.length, `${kind} ${row.ref}`).toBeGreaterThan(10);
        }
      }
    });
  });

  it("starts with no amount that differs, no double payment and no parcel or payment without an order", async () => {
    const got = await reconciliationSummary(tenant.businessId, windowOf({ from: "2026-08-01", to: "2026-12-31" }, TZ));
    for (const kind of ["double_payment", "amount_differs", "cod_amount_differs", "parcel_no_order", "payment_no_order"] as GapKind[]) expect(got.gaps[kind].count, kind).toBe(0);
  });

  describe("a disagreement made on purpose", () => {
    const w = windowOf({ from: "2026-08-01", to: "2026-12-31" }, TZ);
    const whole = () => reconciliationSummary(tenant.businessId, w);

    it("a payment of the wrong amount is found by its order", async () => {
      const before = await whole();
      const target = transactions.find((txn) => txn.status === "success" && txn.orderNumber !== null && txn.orderRef !== null)!;
      await db.transaction.updateMany({ where: { businessId: tenant.businessId, gatewayTransactionId: target.payuId }, data: { amount: target.amount + 50 } });
      const after = await whole();
      expect(after.gaps.amount_differs.count).toBe(before.gaps.amount_differs.count + 1);
      const rows = await reconciliationGaps(tenant.businessId, w, "amount_differs");
      expect(rows.map((row) => row.ref.replace(/^#/, ""))).toEqual([String(target.orderNumber)]);
      expect(rows[0].detail).toMatch(/Paid .* for an order of/);
      await db.transaction.updateMany({ where: { businessId: tenant.businessId, gatewayTransactionId: target.payuId }, data: { amount: target.amount } });
    });

    it("a second successful payment for one order is a double payment", async () => {
      const target = transactions.find((txn) => txn.status === "success" && txn.orderNumber !== null)!;
      const original = await db.transaction.findFirstOrThrow({ where: { businessId: tenant.businessId, gatewayTransactionId: target.payuId } });
      const { id: _id, ...copy } = original;
      void _id;
      const twin = await db.transaction.create({ data: { ...copy, gatewayTransactionId: `${target.payuId}-twin` } });
      const after = await whole();
      expect(after.gaps.double_payment.count).toBe(1);
      const rows = await reconciliationGaps(tenant.businessId, w, "double_payment");
      expect(rows.map((row) => row.ref.replace(/^#/, ""))).toEqual([String(target.orderNumber)]);
      expect(rows[0].detail).toMatch(/2 successful payments/);
      await db.transaction.delete({ where: { id: twin.id } });
      expect((await whole()).gaps.double_payment.count).toBe(0);
    });

    it("a cancelled order that was paid and not refunded is found, and not once the refund is recorded", async () => {
      const paid = transactions.find((txn) => txn.status === "success" && txn.orderNumber !== null && orders.find((order) => order.number === txn.orderNumber)?.cancelledAt);
      expect(paid, "the sample has a cancelled prepaid order").toBeDefined();
      const order = await db.order.findFirstOrThrow({ where: { businessId: tenant.businessId, orderNumber: { in: [String(paid!.orderNumber), `#${paid!.orderNumber}`] } } });
      await db.order.update({ where: { id: order.id }, data: { refundedTotal: 0 } });
      const open = await reconciliationGaps(tenant.businessId, w, "cancelled_but_paid");
      expect(open.map((row) => row.ref.replace("#", ""))).toContain(String(paid!.orderNumber));
      await db.order.update({ where: { id: order.id }, data: { refundedTotal: order.refundedTotal } });
      const closed = await reconciliationGaps(tenant.businessId, w, "cancelled_but_paid");
      expect(closed.map((row) => row.ref.replace("#", ""))).not.toContain(String(paid!.orderNumber));
    });

    it("an order whose parcels and payment are taken away shows as having no parcel and no payment, and is back once they are restored", async () => {
      const stood = orders.find((order) => !order.cancelledAt && order.paymentType === "prepaid" && transactions.some((txn) => txn.status === "success" && txn.orderNumber === order.number))!;
      const awbs = shipments.filter((parcel) => refOf(parcel.orderRef) === String(stood.number)).map((parcel) => parcel.awb);
      const ids = transactions.filter((txn) => txn.status === "success" && txn.orderNumber === stood.number).map((txn) => txn.payuId);
      const parcels = await db.shipment.findMany({ where: { businessId: tenant.businessId, awb: { in: awbs } } });
      const paid = await db.transaction.findMany({ where: { businessId: tenant.businessId, gatewayTransactionId: { in: ids } } });
      expect(parcels.length).toBeGreaterThan(0);
      expect(paid.length).toBe(1);
      const refs = async (kind: GapKind) => (await reconciliationGaps(tenant.businessId, w, kind, 100_000)).map((row) => row.ref.replace(/^#/, ""));
      // The sample itself has a few paid-online orders the transactions report doesn't carry: that is the baseline, and one more joins it.
      const noParcelBefore = await refs("order_no_parcel");
      const noPaymentBefore = await refs("order_no_payment");
      expect(noPaymentBefore).not.toContain(String(stood.number));
      await db.shipment.deleteMany({ where: { id: { in: parcels.map((parcel) => parcel.id) } } });
      await db.transaction.deleteMany({ where: { id: { in: paid.map((txn) => txn.id) } } });
      expect((await refs("order_no_parcel")).sort()).toEqual([...noParcelBefore, String(stood.number)].sort());
      expect((await refs("order_no_payment")).sort()).toEqual([...noPaymentBefore, String(stood.number)].sort());
      await db.shipment.createMany({ data: parcels.map(({ id, ...row }) => (void id, row)) });
      await db.transaction.createMany({ data: paid.map(({ id, ...row }) => (void id, row)) });
      expect((await refs("order_no_parcel")).sort()).toEqual([...noParcelBefore].sort());
      expect((await refs("order_no_payment")).sort()).toEqual([...noPaymentBefore].sort());
    });

    it("a cancelled order whose parcel is live, and a delivered cash-on-delivery order whose collected cash differs, are found", async () => {
      const cancelled = orders.find((order) => order.cancelledAt && shipments.some((parcel) => refOf(parcel.orderRef) === String(order.number)))!;
      const parcel = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, orderRef: { in: [String(cancelled.number), `#${cancelled.number}`] } } });
      await db.shipment.update({ where: { id: parcel.id }, data: { status: "in_transit" } });
      const shipped = await reconciliationGaps(tenant.businessId, w, "cancelled_but_shipped");
      expect(shipped.map((row) => row.ref.replace(/^#/, ""))).toContain(String(cancelled.number));
      await db.shipment.update({ where: { id: parcel.id }, data: { status: parcel.status } });
      expect((await reconciliationGaps(tenant.businessId, w, "cancelled_but_shipped")).map((row) => row.ref.replace(/^#/, ""))).not.toContain(String(cancelled.number));

      const cod = shipments.find((s) => s.status === "delivered" && s.paymentType === "cod" && s.codAmount > 0)!;
      const row = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: cod.awb } });
      await db.shipment.update({ where: { id: row.id }, data: { codAmount: Number(row.codAmount) + 75 } });
      const differs = await reconciliationGaps(tenant.businessId, w, "cod_amount_differs");
      expect(differs.map((entry) => entry.ref.replace(/^#/, ""))).toContain(refOf(cod.orderRef));
      expect(differs.find((entry) => entry.ref.replace(/^#/, "") === refOf(cod.orderRef))!.detail).toMatch(/courier collected .* on delivery for an order of/);
      await db.shipment.update({ where: { id: row.id }, data: { codAmount: row.codAmount } });
      expect((await reconciliationGaps(tenant.businessId, w, "cod_amount_differs")).map((entry) => entry.ref.replace(/^#/, ""))).not.toContain(refOf(cod.orderRef));
    });

    it("a parcel and a payment for orders Shopify never sent are found from their own side", async () => {
      await db.shipment.create({
        data: { businessId: tenant.businessId, awb: "ORPHAN-AWB-1", orderRef: "9999999", courier: "Delhivery", status: "delivered", shippedAt: new Date("2026-10-10T06:00:00Z"), totalCharges: 85 },
      });
      await db.shipment.create({ data: { businessId: tenant.businessId, awb: "ORPHAN-AWB-2", orderRef: null, courier: "DTDC", status: "in_transit", shippedAt: new Date("2026-10-11T06:00:00Z") } });
      await db.transaction.create({
        data: {
          businessId: tenant.businessId, gateway: "payu", gatewayTransactionId: "ORPHAN-TXN-1", merchantTxnId: "NOBODY-1", orderRef: "9999998", amount: 750, status: "success",
          paymentMethod: "UPI", transactedAt: new Date("2026-10-12T06:00:00Z"),
        },
      });
      const october = windowOf({ from: "2026-10-01", to: "2026-10-31" }, TZ);
      const got = await reconciliationSummary(tenant.businessId, october);
      expect(got.gaps.parcel_no_order.count).toBe(2);
      expect(got.gaps.payment_no_order).toEqual({ count: 1, amount: 750 });
      const parcels = await reconciliationGaps(tenant.businessId, october, "parcel_no_order");
      expect(parcels.map((row) => [row.ref, row.orderRef])).toEqual([["ORPHAN-AWB-2", null], ["ORPHAN-AWB-1", "9999999"]]);
      expect(parcels[1].detail).toMatch(/Names order 9999999, which isn't in Shopify's export/);
      expect(parcels[0].detail).toMatch(/gives no order/);
      const payments = await reconciliationGaps(tenant.businessId, october, "payment_no_order");
      expect(payments.map((row) => [row.ref, row.amount])).toEqual([["ORPHAN-TXN-1", 750]]);
      // Outside October they aren't counted.
      expect((await reconciliationSummary(tenant.businessId, windowOf({ from: "2026-09-01", to: "2026-09-30" }, TZ))).gaps.parcel_no_order.count).toBe(0);
      await db.shipment.deleteMany({ where: { businessId: tenant.businessId, awb: { startsWith: "ORPHAN-" } } });
      await db.transaction.deleteMany({ where: { businessId: tenant.businessId, gatewayTransactionId: "ORPHAN-TXN-1" } });
    });
  });

  it("finds nothing for another business, and borrows nothing from this one", async () => {
    const other = await createTenant("reconciliation-other");
    try {
      await importFile(other, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders.slice(0, 60)) });
      const got = await reconciliationSummary(other.businessId, windowOf({ from: "2026-08-01", to: "2026-12-31" }, TZ));
      expect(got.orders.placed).toBeGreaterThan(0);
      // It has orders and nothing else: every order that stood lacks a parcel, and no parcel or payment exists to be unmatched.
      expect(got.gaps.order_no_parcel.count).toBe(got.orders.stood);
      expect(got.parcels).toEqual({ pickedUp: 0, unmatched: 0 });
      expect(got.payments).toMatchObject({ successful: 0, unmatched: 0 });
    } finally {
      await other.dispose();
    }
  });
});
