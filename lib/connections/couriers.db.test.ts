// Courier platforms against the real database: a Shiprocket or Delhivery read goes through the same shipments importer Prozo's report does, and every
// screen that asks "are there shipments?" says yes for any courier, not only Prozo.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCoverage } from "@/lib/coverage";
import { db } from "@/lib/db";
import { runImport, runValidation } from "@/lib/imports/jobs";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { createTenant, importFile, rollback, type Tenant } from "@/tests/db/harness";
import { delhiveryRows, createDelhiveryConnector, type DelhiveryShipment } from "./delhivery";
import { fakeHttp } from "./fake-http";
import { courierCsv } from "./courier-csv";
import { runConnection, type RunDeps } from "./runner";
import { saveConnection, type ConnectionActor } from "./service";
import { createShiprocketConnector, shiprocketRows, type SrOrder } from "./shiprocket";
import { waybillsToTrack } from "./waybills";

process.env.AUTH_SECRET ||= "a-test-auth-secret-that-is-long-enough";

const TZ = "Asia/Kolkata";
const NOW = new Date("2026-12-15T10:00:00.000Z");

const sr = (n: number, status: string, over: Partial<SrOrder["shipments"] extends (infer S)[] | undefined ? S : never> = {}): SrOrder => ({
  channel_order_id: `#${2000 + n}`,
  status,
  payment_method: n % 2 ? "cod" : "prepaid",
  total: "1000.00",
  created_at: "10 Dec 2026, 03:03 PM",
  shipments: [{ courier: "Xpressbees", awb: `SR${1000 + n}`, pickup_scheduled_date: "2026-12-11 10:00:00", delivered_date: status === "DELIVERED" ? "2026-12-13 17:30:00" : null, rto_delivered_date: status === "RTO DELIVERED" ? "2026-12-14 12:00:00" : "0000-00-00 00:00:00", ...over }],
});

describe("courier sources, against the database", () => {
  let none: Tenant;
  let a: Tenant;
  let b: Tenant;
  beforeAll(async () => {
    none = await createTenant("couriers-none");
    a = await createTenant("couriers-a");
    b = await createTenant("couriers-b");
  });
  afterAll(async () => {
    await none?.dispose();
    await a?.dispose();
    await b?.dispose();
  });

  it("loads a Shiprocket read as parcels, with each status read the way the courier means it", async () => {
    const { csv } = courierCsv(shiprocketRows([sr(1, "DELIVERED"), sr(2, "RTO DELIVERED"), sr(3, "IN TRANSIT"), sr(4, "CANCELED"), sr(5, "UNDELIVERED")], new Map()));
    const result = await importFile(a, { source: "shiprocket", reportType: "shipments", fileName: "API sync - Shiprocket shipments.csv", content: csv });
    expect(result.summary.imported).toMatchObject({ created: 5, updated: 0, skipped: 0 });
    const stored = new Map((await db.shipment.findMany({ where: { businessId: a.businessId } })).map((s) => [s.awb, s]));
    expect([1, 2, 3, 4, 5].map((n) => stored.get(`SR${1000 + n}`)?.status)).toEqual(["delivered", "rto", "in_transit", "cancelled", "ndr"]);
    expect(stored.get("SR1001")).toMatchObject({ courier: "Xpressbees", paymentType: "cod", orderRef: "2001" });
    expect(Number(stored.get("SR1001")!.codAmount)).toBe(1000);
    expect(stored.get("SR1002")!.rtoDeliveredAt).not.toBeNull();
    // The order list carries no charges, so they are "not reported", never zero.
    expect(stored.get("SR1001")!.forwardShippingCost).toBeNull();
  });

  it("counts any courier as shipments for coverage: none before, yes after a Shiprocket import, and for a Delhivery one too", async () => {
    expect((await getCoverage(none.businessId)).prozo).toBe(false);
    expect((await getCoverage(a.businessId)).prozo).toBe(true);
    const track: DelhiveryShipment = { AWB: "D1", ReferenceNo: "9001", OrderType: "Pre-paid", PickUpDate: "2026-12-10T17:14:21", Status: { Status: "In Transit", StatusType: "UD", StatusDateTime: "2026-12-11T08:00:00" }, Consignee: { City: "Surat", State: "Gujarat", PinCode: 395006 } };
    await importFile(b, { source: "delhivery", reportType: "shipments", fileName: "API sync - Delhivery tracking.csv", content: courierCsv(delhiveryRows([track])).csv });
    expect((await getCoverage(b.businessId)).prozo).toBe(true);
    expect(await db.shipment.findFirstOrThrow({ where: { businessId: b.businessId, awb: "D1" } })).toMatchObject({ courier: "Delhivery", status: "in_transit", city: "Surat", state: "Gujarat", pincode: "395006" });
  });

  it("the Operations date range sees a courier's import, with no gap for the days it covers", async () => {
    const coverage = await shipmentCoverage(a.businessId, TZ);
    expect(coverage).toMatchObject({ from: "2026-12-11", to: "2026-12-11" });
    expect(coverage?.gaps).toEqual([]);
  });

  it("updates the same parcel when a later read says it was delivered, and undoes exactly that read", async () => {
    const before = await db.shipment.findFirstOrThrow({ where: { businessId: b.businessId, awb: "D1" } });
    const delivered: DelhiveryShipment = { AWB: "D1", ReferenceNo: "9001", OrderType: "Pre-paid", PickUpDate: "2026-12-10T17:14:21", DispatchCount: 1, Status: { Status: "Delivered", StatusType: "DL", StatusDateTime: "2026-12-12T11:00:00" } };
    const second = await importFile(b, { source: "delhivery", reportType: "shipments", fileName: "API sync - Delhivery tracking 2.csv", content: courierCsv(delhiveryRows([delivered])).csv });
    expect(second.summary.imported).toMatchObject({ created: 0, updated: 1 });
    const after = await db.shipment.findFirstOrThrow({ where: { businessId: b.businessId, awb: "D1" } });
    expect(after).toMatchObject({ status: "delivered", city: "Surat" });
    await rollback(b, second.importId);
    expect(await db.shipment.findFirstOrThrow({ where: { businessId: b.businessId, awb: "D1" } })).toMatchObject({ status: before.status, deliveredAt: before.deliveredAt });
  });

  describe("a connection reading each courier", () => {
    const deps = (connectors: RunDeps["connectors"]): RunDeps => ({ connectors, now: () => NOW, allowLocal: false, advance: async (importId, stage) => (stage === "validate" ? runValidation(importId) : runImport(importId)) });

    it("saves a Shiprocket login, reads it through the import pipeline, and records the run", async () => {
      const owner = { id: b.userId, businessId: b.businessId, permissions: ["admin.users"] } as ConnectionActor;
      const { http } = fakeHttp((call) => {
        if (call.url.endsWith("/auth/login")) return { body: { token: "tok-abc" } };
        if (call.url.includes("/ndr/all")) return { body: { data: [], meta: { pagination: { total_pages: 1 } } } };
        return { body: { data: [sr(7, "DELIVERED")], meta: { pagination: { total_pages: 1 } } } };
      });
      const connectors = { shiprocket: createShiprocketConnector(http) };
      const saved = await saveConnection(owner, { source: "shiprocket", account: "api-user@brand.example", keys: { password: "correct-horse-battery" } }, { connectors, allowLocal: false, now: () => NOW });
      expect(await runConnection(saved.id, "manual", deps(connectors))).toBe("ok");
      expect(await db.shipment.findFirst({ where: { businessId: b.businessId, awb: "SR1007" } })).toMatchObject({ status: "delivered" });
      const run = await db.syncRun.findFirstOrThrow({ where: { connectionId: saved.id, status: "ok" } });
      expect(run).toMatchObject({ report: "shipments", rowsFetched: 1 });
      expect(await db.connection.findUniqueOrThrow({ where: { id: saved.id } })).toMatchObject({ status: "ok", cursor: { shipments: "2026-12-15" } });
    });

    it("asks Delhivery about the open parcels and the tracking numbers on recent orders that have no parcel, not the settled ones", async () => {
      await db.order.create({ data: { businessId: b.businessId, shopifyOrderId: "55001", orderNumber: "5001", orderDate: new Date("2026-12-12T05:00:00Z"), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: 100, total: 100, trackingNumbers: "NEWAWB1 D1 SR1007" } });
      // SR1007 is delivered, so it is not asked about; D1 (put back to in transit by the undo above) is still open; NEWAWB1 has no parcel yet.
      expect([...(await waybillsToTrack(db, b.businessId, "delhivery"))].sort()).toEqual(["D1", "NEWAWB1"]);
      // An open Delhivery parcel is asked about again; an open parcel of another courier is not.
      await db.shipment.create({ data: { businessId: b.businessId, awb: "OPEN1", courier: "Delhivery Surface", status: "in_transit", shippedAt: new Date("2026-12-13T05:00:00Z") } });
      await db.shipment.create({ data: { businessId: b.businessId, awb: "OTHER1", courier: "Xpressbees", status: "in_transit", shippedAt: new Date("2026-12-13T05:00:00Z") } });
      expect([...(await waybillsToTrack(db, b.businessId, "delhivery"))].sort()).toEqual(["D1", "NEWAWB1", "OPEN1"]);

      const owner = { id: b.userId, businessId: b.businessId, permissions: ["admin.users"] } as ConnectionActor;
      const asked: string[] = [];
      const { http } = fakeHttp((call) => {
        const awbs = new URL(call.url).searchParams.get("waybill")!.split(",");
        asked.push(...awbs);
        return { body: { ShipmentData: awbs.map((AWB) => ({ Shipment: { AWB, ReferenceNo: "5001", OrderType: "COD", CODAmount: 100, PickUpDate: "2026-12-13T09:00:00", Status: { Status: "Delivered", StatusType: "DL", StatusDateTime: "2026-12-14T10:00:00" } } })) } };
      });
      const connectors = { delhivery: createDelhiveryConnector(http) };
      const saved = await saveConnection(owner, { source: "delhivery", account: "brand-a-delhivery", keys: { apiToken: "0123456789abcdef" } }, { connectors, allowLocal: false, now: () => NOW });
      asked.length = 0;
      expect(await runConnection(saved.id, "manual", deps(connectors))).toBe("ok");
      expect(asked.sort()).toEqual(["D1", "NEWAWB1", "OPEN1"]);
      expect((await db.shipment.findMany({ where: { businessId: b.businessId, awb: { in: ["D1", "NEWAWB1", "OPEN1"] } } })).map((s) => s.status)).toEqual(["delivered", "delivered", "delivered"]);
      // Settled now, so the next read has nothing to ask about.
      expect(await waybillsToTrack(db, b.businessId, "delhivery")).toEqual([]);
    });
  });
});
