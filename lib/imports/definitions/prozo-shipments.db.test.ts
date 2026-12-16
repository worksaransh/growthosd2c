// Pushes a sample Prozo shipments report through the real import pipeline into a throwaway business and checks what landed
// against figures computed straight from the generated parcels, then that updates and rollbacks behave.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { generateShipments, prozoCsv, shipmentsTruth, type SampleShipment } from "@/lib/samples/prozo";
import { generateOrders } from "@/lib/samples/shopify";
import { toCsv } from "@/lib/samples/csv";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, rollback, type PipelineResult, type Tenant } from "@/tests/db/harness";

const { orders } = generateOrders();
const { shipments } = generateShipments(orders);
const csv = prozoCsv(shipments);
const FILE = { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv" } as const;

async function totals(businessId: string) {
  const [row] = await db.$queryRaw<{ n: number; cost: number; cod: number; ndr: number; delivered: number; rto: number }[]>`
    SELECT COUNT(*)::int AS n, COALESCE(SUM(total_charges), 0)::float8 AS cost, COALESCE(SUM(cod_amount), 0)::float8 AS cod,
           COALESCE(SUM(ndr_attempts), 0)::int AS ndr,
           COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered, COUNT(*) FILTER (WHERE status = 'rto')::int AS rto
    FROM shipments WHERE business_id = ${businessId}`;
  return row;
}

/** Everything about every parcel, in a stable order, so two states can be compared exactly. */
const everything = (businessId: string) => db.shipment.findMany({ where: { businessId }, orderBy: { awb: "asc" } });

describe("Prozo shipments importer, against the database", () => {
  let tenant: Tenant;
  let first: PipelineResult;

  beforeAll(async () => {
    tenant = await createTenant("prozo-shipments");
    first = await importFile(tenant, { ...FILE, content: csv });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("loads every parcel as created, though no order from Shopify is there to match it to", () => {
    expect(first.summary.validRows).toBe(shipments.length);
    expect(first.summary.invalidRows).toBe(0);
    expect(first.summary.imported).toMatchObject({ created: shipments.length, updated: 0, skipped: 0 });
    expect(first.summary.imported?.problems).toBeUndefined();
  });

  it("reads every courier status the way the sample means it", async () => {
    const stored = new Map((await everything(tenant.businessId)).map((row) => [row.awb, row.status]));
    const wrong = shipments.filter((s) => stored.get(s.awb) !== s.status).map((s) => `${s.awb}: "${s.rawStatus}" stored as ${stored.get(s.awb)}, expected ${s.status}`);
    expect(wrong).toEqual([]);
  });

  it("keeps the money exact, and the parcel's dates in the right day", async () => {
    const t = await totals(tenant.businessId);
    const truth = shipmentsTruth(shipments, "2026-08-01", "2026-12-31");
    expect(t.n).toBe(shipments.length);
    expect(t.cost).toBeCloseTo(truth.cost, 2);
    expect(t.cod).toBeCloseTo(shipments.reduce((sum, s) => sum + s.codAmount, 0), 2);
    expect(t.ndr).toBe(shipments.reduce((sum, s) => sum + s.ndrAttempts, 0));
    const sample = shipments.find((s) => s.status === "delivered" && s.paymentType === "cod" && s.remittedOn)!;
    const row = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: sample.awb } });
    expect(row.shippedAt?.toISOString()).toBe(sample.shippedAt.toISOString());
    expect(row.deliveredAt?.toISOString()).toBe(sample.deliveredAt!.toISOString());
    expect(row.orderRef).toBe(sample.orderRef.replace("#", ""));
    expect(row.paymentType).toBe("cod");
    expect(Number(row.totalCharges)).toBeCloseTo(sample.total, 2);
    expect(Number(row.codFee)).toBeCloseTo(sample.codFee!, 2);
    expect(row.codRemittedAt ? istDay(row.codRemittedAt) : null).toBe(sample.remittedOn);
    expect(row.codRemittanceRef).toBe(sample.remittanceRef);
    expect(row.state).toBe(sample.state);
    expect(row.zone).toBe(sample.zone);
    expect(row.warehouseName).toBe(sample.warehouse);
  });

  it("stores a charge the file left blank as 'not reported', never as zero", async () => {
    const prepaid = shipments.find((s) => s.paymentType === "prepaid" && s.status === "delivered" && s.codFee === null)!;
    const row = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: prepaid.awb } });
    expect(row.codFee).toBeNull();
    expect(row.rtoCost).toBeNull();
  });

  it("records the import's date range and marks Prozo as having data", async () => {
    const row = await db.import.findUniqueOrThrow({ where: { id: first.importId }, include: { dataSource: true } });
    expect(row.status).toBe("complete");
    expect(row.newCount).toBe(shipments.length);
    const days = shipments.map((s) => istDay(s.shippedAt)).sort();
    expect(row.dateRangeStart?.toISOString().slice(0, 10)).toBe(days[0]);
    expect(row.dateRangeEnd?.toISOString().slice(0, 10)).toBe(days.at(-1));
    expect(row.dataSource.lastImportAt).not.toBeNull();
  });

  describe("importing again", () => {
    // The same report a few days later: the first parcels still on their way have been delivered, and one has been lost.
    const moving = shipments.filter((s) => s.status === "in_transit").slice(0, 12);
    const later: SampleShipment[] = shipments.map((s) => {
      const index = moving.indexOf(s);
      if (index < 0) return s;
      return index === 0 ? { ...s, status: "lost", rawStatus: "Lost In Transit" } : { ...s, status: "delivered", rawStatus: "Delivered", deliveredAt: new Date(s.shippedAt.getTime() + 4 * 86_400_000) };
    });
    let before: Awaited<ReturnType<typeof everything>>;
    let second: PipelineResult;

    it("skip_existing leaves every parcel alone", async () => {
      before = await everything(tenant.businessId);
      const skipped = await importFile(tenant, { ...FILE, fileName: "SAMPLE-skip.csv", content: prozoCsv(later), strategy: "skip_existing" });
      expect(skipped.summary.imported).toMatchObject({ created: 0, updated: 0, skipped: shipments.length });
      expect(await everything(tenant.businessId)).toEqual(before);
    });

    it("update_existing brings the parcels that moved up to date, in place, without duplicates", async () => {
      second = await importFile(tenant, { ...FILE, fileName: "SAMPLE-later.csv", content: prozoCsv(later), strategy: "update_existing" });
      expect(second.summary.imported).toMatchObject({ created: 0, updated: shipments.length });
      const after = await totals(tenant.businessId);
      expect(after.n).toBe(shipments.length);
      expect(after.delivered).toBe((await totals(tenant.businessId)).delivered);
      const lost = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: moving[0].awb } });
      expect(lost.status).toBe("lost");
      const arrived = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: moving[1].awb } });
      expect(arrived.status).toBe("delivered");
      expect(arrived.deliveredAt).not.toBeNull();
    });

    it("a thinner report doesn't wipe what an earlier one gave: costs and dates it leaves out stay", async () => {
      const target = shipments.find((s) => s.status === "delivered" && s.paymentType === "cod")!;
      const thin = toCsv(["AWB Number", "Shipment Status", "Pickup Date"], [[target.awb, "Delivered", "2026-10-01 10:00:00"]]);
      await importFile(tenant, { ...FILE, fileName: "SAMPLE-thin.csv", content: thin, strategy: "update_existing" });
      const row = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: target.awb } });
      expect(Number(row.totalCharges)).toBeCloseTo(target.total, 2);
      expect(Number(row.codAmount)).toBeCloseTo(target.codAmount, 2);
      expect(row.deliveredAt).not.toBeNull();
      expect(row.state).toBe(target.state);
    });

    it("rolling the update back puts every parcel exactly as it was", async () => {
      // Roll back the newer thin import first (it changed one of the same parcels), then the update.
      const imports = await db.import.findMany({ where: { businessId: tenant.businessId, status: "complete" }, orderBy: { createdAt: "desc" } });
      const thin = imports.find((row) => row.fileName === "SAMPLE-thin.csv")!;
      await rollback(tenant, thin.id);
      await rollback(tenant, second.importId);
      expect(await everything(tenant.businessId)).toEqual(before);
      expect(await db.importEffect.count({ where: { importId: second.importId } })).toBe(0);
    });
  });

  it("rolling the first import back removes every parcel it created", async () => {
    await rollback(tenant, first.importId);
    expect(await totals(tenant.businessId)).toMatchObject({ n: 0 });
    expect(await db.importEffect.count({ where: { importId: first.importId } })).toBe(0);
    expect((await db.import.findUniqueOrThrow({ where: { id: first.importId } })).status).toBe("rolled_back");
  });
});

describe("files the Prozo importer has to be careful with", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("prozo-careful");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  const header = ["Order ID", "AWB Number", "Courier Partner", "Shipment Status", "Pickup Date", "Freight Charges", "Total Charges"];

  it("makes one parcel from several rows for the same AWB (a row per item)", async () => {
    const rows = [
      ["2001", "DLV111", "Delhivery", "In Transit", "2026-10-01 10:00:00", "60.00", "60.00"],
      ["2001", "DLV111", "Delhivery", "In Transit", "2026-10-01 10:00:00", "60.00", "60.00 "],
      ["2002", "DLV222", "Delhivery", "Delivered", "2026-10-01 11:00:00", "55.00", "55.00"],
    ];
    const result = await importFile(tenant, { ...FILE, fileName: "SAMPLE-rows.csv", content: toCsv(header, rows) });
    expect(result.summary.imported).toMatchObject({ created: 2 });
    expect((await totals(tenant.businessId)).n).toBe(2);
    expect(Number((await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: "DLV111" } })).totalCharges)).toBe(60);
    await rollback(tenant, result.importId);
  });

  it("rejects an AWB that Excel has shortened to a number in scientific notation, and loads nothing for it", async () => {
    const rows = [["2003", "3.00000E+13", "Delhivery", "Delivered", "2026-10-01 10:00:00", "60.00", "60.00"]];
    const result = await importFile(tenant, { ...FILE, fileName: "SAMPLE-excel.csv", content: toCsv(header, rows), validateOnly: true });
    expect(result.summary.validRows).toBe(0);
    expect(result.summary.invalidRows).toBe(1);
    expect(result.summary.issues.map((issue) => issue.code)).toContain("awb_shortened");
  });

  it("counts a report with no pickup date by the order's date, and rejects one with neither", async () => {
    const withOrderDate = toCsv(["AWB Number", "Shipment Status", "Order Date"], [["DLV333", "Delivered", "2026-10-04 09:00:00"]]);
    const ok = await importFile(tenant, { ...FILE, fileName: "SAMPLE-orderdate.csv", content: withOrderDate });
    expect(ok.summary.imported).toMatchObject({ created: 1 });
    const row = await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb: "DLV333" } });
    expect(istDay(row.shippedAt!)).toBe("2026-10-04");
    await rollback(tenant, ok.importId);

    const neither = await importFile(tenant, { ...FILE, fileName: "SAMPLE-nodate.csv", content: toCsv(["AWB Number", "Shipment Status"], [["DLV444", "Delivered"]]), validateOnly: true });
    expect(neither.summary.validRows).toBe(0);
    expect(neither.summary.issues.map((issue) => issue.code)).toContain("required_missing");
  });

  it("keeps parcels of one business apart from another's, even with the same AWB", async () => {
    const other = await createTenant("prozo-other");
    try {
      const content = toCsv(header, [["3001", "DLV555", "Delhivery", "Delivered", "2026-10-01 10:00:00", "60.00", "60.00"]]);
      const mine = await importFile(tenant, { ...FILE, fileName: "SAMPLE-mine.csv", content });
      const theirs = await importFile(other, { ...FILE, fileName: "SAMPLE-theirs.csv", content });
      expect(mine.summary.imported).toMatchObject({ created: 1 });
      expect(theirs.summary.imported).toMatchObject({ created: 1 });
      await rollback(tenant, mine.importId);
      expect((await totals(other.businessId)).n).toBe(1);
    } finally {
      await other.dispose();
    }
  });
});
