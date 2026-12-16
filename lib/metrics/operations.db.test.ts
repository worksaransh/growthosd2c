// Loads a sample Shopify export and the matching Prozo shipments through the real pipeline, then asks the operations metrics
// for several periods and compares every figure with totals worked out independently from the generated parcels.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateShipments, prozoCsv, shipmentsTruth } from "@/lib/samples/prozo";
import { toCsv } from "@/lib/samples/csv";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { windowOf } from "./period";
import { ndrReasons, shipmentCoverage, shipmentList, shipmentSummary, shipmentsBy, shipmentsByDay } from "./operations";
import { refundSummary } from "./sales";

const TZ = "Asia/Kolkata";
const { orders } = generateOrders();
const { shipments } = generateShipments(orders);
const days = shipments.map((s) => istDay(s.shippedAt)).sort();
const FIRST = days[0];
const LAST = days.at(-1)!;

const PERIODS = [
  ["the whole sample", FIRST, LAST],
  ["October", "2026-10-01", "2026-10-31"],
  ["September", "2026-09-01", "2026-09-30"],
  ["a single day", "2026-10-15", "2026-10-15"],
  ["a week", "2026-10-05", "2026-10-11"],
  ["the last days, whose parcels are still on their way", "2026-10-28", "2026-11-05"],
  ["a range after the data ends", "2026-12-01", "2026-12-31"],
] as const;

describe("operations metrics, against the database", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("operations-metrics");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  describe.each(PERIODS)("%s", (_name, from, to) => {
    const w = windowOf({ from, to }, TZ);
    const truth = shipmentsTruth(shipments, from, to);

    it("matches the independently computed summary", async () => {
      const got = await shipmentSummary(tenant.businessId, w);
      expect(got).toMatchObject({
        shipments: truth.shipments, delivered: truth.delivered, rto: truth.rto, ndr: truth.ndr, inTransit: truth.inTransit, cancelled: truth.cancelled, lost: truth.lost,
        ndrShipments: truth.ndrShipments, ndrDelivered: truth.ndrDelivered, ndrRto: truth.ndrRto, ndrOpen: truth.ndrOpen,
      });
      expect(got.cost).toBeCloseTo(truth.cost, 2);
      expect(got.rtoCost).toBeCloseTo(truth.rtoCost, 2);
      expect(got.codCollected).toBeCloseTo(truth.codCollected, 2);
      expect(got.codRemitted).toBeCloseTo(truth.codRemitted, 2);
      if (truth.avgDeliveryDays === null) expect(got.avgDeliveryDays).toBeNull();
      else expect(got.avgDeliveryDays).toBeCloseTo(truth.avgDeliveryDays, 4);
      expect(got.shipmentsWithCost).toBe(truth.shipments);
    });

    it("splits by courier and by state without losing or inventing a parcel", async () => {
      const couriers = await shipmentsBy(tenant.businessId, w, "courier");
      expect(couriers.reduce((sum, row) => sum + row.shipments, 0)).toBe(truth.shipments);
      for (const row of couriers) {
        const expected = truth.byCourier[row.key];
        expect(row.shipments).toBe(expected.shipments);
        expect(row.delivered).toBe(expected.delivered);
        expect(row.rto).toBe(expected.rto);
        expect(row.cost).toBeCloseTo(expected.cost, 2);
      }
      const states = await shipmentsBy(tenant.businessId, w, "state");
      for (const row of states) {
        const expected = truth.byState[row.key];
        expect(row.shipments).toBe(expected.shipments);
        expect(row.rto).toBe(expected.rto);
      }
      const payments = await shipmentsBy(tenant.businessId, w, "payment_type");
      expect(payments.reduce((sum, row) => sum + row.shipments, 0)).toBe(truth.shipments);
    });

    it("adds up day by day, with no gaps in the days", async () => {
      const daily = await shipmentsByDay(tenant.businessId, w, { from, to }, TZ);
      const expectedDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
      expect(daily).toHaveLength(expectedDays);
      expect(daily.reduce((sum, day) => sum + day.shipments, 0)).toBe(truth.shipments);
      expect(daily.reduce((sum, day) => sum + day.delivered, 0)).toBe(truth.delivered);
    });

    it("lists the parcels and the failed-delivery reasons, accounting for every one", async () => {
      const list = await shipmentList(tenant.businessId, w, { limit: 100_000 });
      expect(list).toHaveLength(truth.shipments);
      const reasons = await ndrReasons(tenant.businessId, w);
      const expectedReasons = shipments.filter((s) => istDay(s.shippedAt) >= from && istDay(s.shippedAt) <= to && (s.ndrAttempts > 0 || s.status === "ndr"));
      expect(reasons.reduce((sum, row) => sum + row.shipments, 0)).toBe(expectedReasons.length);
    });
  });

  it("ties every parcel to its Shopify order by the order reference", async () => {
    const got = await shipmentSummary(tenant.businessId, windowOf({ from: FIRST, to: LAST }, TZ));
    expect(got.matched).toBe(shipments.length);
    const list = await shipmentList(tenant.businessId, windowOf({ from: FIRST, to: LAST }, TZ), { limit: 5 });
    expect(list.every((row) => row.matched)).toBe(true);
  });

  it("knows which days it has parcels for", async () => {
    expect(await shipmentCoverage(tenant.businessId, TZ)).toEqual({ from: FIRST, to: LAST, gaps: [] });
  });

  it("knows when a business has no shipments", async () => {
    const other = await createTenant("operations-empty");
    try {
      expect(await shipmentCoverage(other.businessId, TZ)).toBeNull();
      expect(await shipmentSummary(other.businessId, windowOf({ from: FIRST, to: LAST }, TZ))).toMatchObject({ shipments: 0, avgDeliveryDays: null, cost: 0 });
    } finally {
      await other.dispose();
    }
  });

  it("counts refunded orders the way net revenue does", async () => {
    const got = await refundSummary(tenant.businessId, windowOf({ from: "2026-10-01", to: "2026-10-31" }, TZ));
    const october = orders.filter((order) => istDay(order.createdAt) >= "2026-10-01" && istDay(order.createdAt) <= "2026-10-31" && !order.cancelledAt);
    expect(got.netOrders).toBe(october.length);
    expect(got.refundedOrders).toBe(october.filter((order) => order.refunded > 0).length);
  });
});

describe("operations metrics, when the courier's report leaves things out", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("operations-thin");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    // A thin report: only the AWB, the order it is for, the status and the pickup day. No payment mode, state, value or charge.
    const some = shipments.filter((s) => s.status === "delivered" || s.status === "rto").slice(0, 80);
    const rows = some.map((s) => [s.orderRef.replace("#", ""), s.awb, s.status === "rto" ? "RTO Delivered" : "Delivered", istDay(s.shippedAt)]);
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-thin.csv", content: toCsv(["Order ID", "AWB Number", "Shipment Status", "Pickup Date"], rows) });
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("takes the payment mode and the state from the matched Shopify order", async () => {
    const w = windowOf({ from: FIRST, to: LAST }, TZ);
    const states = await shipmentsBy(tenant.businessId, w, "state");
    expect(states.map((row) => row.key)).not.toContain("Not stated");
    const payments = await shipmentsBy(tenant.businessId, w, "payment_type");
    expect(payments.map((row) => row.key).sort()).toEqual(["cod", "prepaid"]);
  });

  it("doesn't turn missing charges into zero: no cost is reported, and none is added up", async () => {
    const got = await shipmentSummary(tenant.businessId, windowOf({ from: FIRST, to: LAST }, TZ));
    expect(got.shipments).toBe(80);
    expect(got.shipmentsWithCost).toBe(0);
    expect(got.cost).toBe(0);
  });
});
