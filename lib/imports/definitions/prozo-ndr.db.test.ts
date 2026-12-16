// The NDR report against the database: it adds reasons to parcels the shipments report already loaded, never invents a parcel, never wipes a reason with a
// blank, never changes a status or a location, and undoing it puts the parcels back exactly. Also the real Prozo file's "Total Attempts" and "Pickup ..." columns.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { toCsv } from "@/lib/samples/csv";
import { createTenant, importFile, rollback, type Tenant } from "@/tests/db/harness";

const SHIPMENTS = { source: "prozo", reportType: "shipments" } as const;
const NDR = { source: "prozo", reportType: "ndr" } as const;

// A small shipments file in the real file's own shape: statuses with underscores, "Total Attempts", and the pickup (warehouse) location.
const HEADER = ["AWB", "Order ID", "Courier Partner", "Status", "Order Date", "Pickup Date", "Delivery Date", "Payment Mode", "Total Attempts", "Pickup Name", "Pickup City", "Pickup State", "Pickup Pincode"];
const PARCELS: string[][] = [
  ["A100", "9001", "DTDC", "DELIVERED", "2026-10-01 10:00:00", "2026-10-02 10:00:00", "2026-10-04 10:00:00", "COD", "1", "Gurugram", "Gurugram", "Haryana", "122001"],
  ["A101", "9002", "DTDC", "DELIVERED", "2026-10-01 10:00:00", "2026-10-02 10:00:00", "2026-10-06 10:00:00", "COD", "3", "Gurugram", "Gurugram", "Haryana", "122001"],
  ["A102", "9003", "Bluedart", "FAILED_DELIVERY", "2026-10-01 10:00:00", "2026-10-02 10:00:00", "", "Prepaid", "2", "Gurugram", "Gurugram", "Haryana", "122001"],
  ["A103", "9004", "Bluedart", "OUT_FOR_DELIVERY", "2026-10-01 10:00:00", "2026-10-02 10:00:00", "", "COD", "1", "Gurugram", "Gurugram", "Haryana", "122001"],
  ["A104", "9005", "Xpressbees", "RTO_INTRANSIT", "2026-10-01 10:00:00", "2026-10-02 10:00:00", "", "COD", "4", "Gurugram", "Gurugram", "Haryana", "122001"],
];

describe("the real Prozo shipments file's shape, against the database", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("prozo-real-shape");
    await importFile(tenant, { ...SHIPMENTS, fileName: "real-shape.csv", content: toCsv(HEADER, PARCELS) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  const parcel = (awb: string) => db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb } });

  it("stores failed and out-for-delivery parcels as what they are, not as delivered", async () => {
    expect((await parcel("A100")).status).toBe("delivered");
    expect((await parcel("A102")).status).toBe("ndr");
    expect((await parcel("A103")).status).toBe("in_transit");
    expect((await parcel("A104")).status).toBe("rto"); // RTO in transit, with no return date in the file
  });

  it("counts failed attempts, not total attempts: delivered first time is no failure", async () => {
    expect(await Promise.all(["A100", "A101", "A102", "A103", "A104"].map(async (awb) => (await parcel(awb)).ndrAttempts))).toEqual([0, 2, 2, 0, 4]);
  });

  it("doesn't take the warehouse's state, city or pincode as where the parcel went", async () => {
    for (const awb of ["A100", "A104"]) {
      const row = await parcel(awb);
      expect([row.state, row.city, row.pincode]).toEqual([null, null, null]);
      expect(row.warehouseName).toBe("Gurugram");
    }
  });
});

describe("Prozo NDR report importer, against the database", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("prozo-ndr");
    await importFile(tenant, { ...SHIPMENTS, fileName: "shipments.csv", content: toCsv(HEADER, PARCELS) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  const NDR_HEADER = ["AWB Number", "NDR Reason", "NDR Comments", "NDR Status", "NDR Reported Date", "OFD Attempts", "State", "City"];
  const everything = () => db.shipment.findMany({ where: { businessId: tenant.businessId }, orderBy: { awb: "asc" } });
  const reasonOf = async (awb: string) => (await db.shipment.findFirstOrThrow({ where: { businessId: tenant.businessId, awb } })).ndrReason;

  it("adds the reason to the parcel, raises a failed-attempt count of zero to one, and changes nothing else", async () => {
    const before = await everything();
    const result = await importFile(tenant, {
      ...NDR,
      fileName: "ndr-1.csv",
      content: toCsv(NDR_HEADER, [
        ["A100", "Rejected by customer", "refused at the door", "INITIATED", "5 Oct 2026", "", "Delhi", "Delhi"],
        ["A102", "Address issue", "", "INITIATED", "5 Oct 2026", "", "Punjab", "Ludhiana"],
        ["A103", "", "", "INITIATED", "5 Oct 2026", "", "Delhi", "Delhi"],
      ]),
    });
    expect(result.summary.imported).toMatchObject({ updated: 3, created: 0 });
    const after = await everything();
    const changed = (awb: string) => ({ before: before.find((p) => p.awb === awb)!, after: after.find((p) => p.awb === awb)! });

    expect(await reasonOf("A100")).toBe("Rejected by customer");
    expect(changed("A100").after.ndrAttempts).toBe(1); // delivered first time had 0; a failed delivery means at least 1
    expect(await reasonOf("A102")).toBe("Address issue");
    expect(changed("A102").after.ndrAttempts).toBe(2); // already 2: unchanged
    expect(await reasonOf("A103")).toBeNull(); // a blank reason sets nothing
    expect(changed("A103").after.ndrAttempts).toBe(1);

    // Never the status, never the location.
    for (const awb of ["A100", "A102", "A103"]) {
      expect(changed(awb).after.status).toBe(changed(awb).before.status);
      expect([changed(awb).after.state, changed(awb).after.city]).toEqual([changed(awb).before.state, changed(awb).before.city]);
    }
    // Parcels not on the report are untouched.
    expect(changed("A101").after).toEqual(changed("A101").before);
  });

  it("is safe to import again: nothing changes the second time", async () => {
    const before = await everything();
    const again = await importFile(tenant, {
      ...NDR,
      fileName: "ndr-1-again.csv",
      content: toCsv(NDR_HEADER, [["A100", "Rejected by customer", "", "INITIATED", "5 Oct 2026", "", "", ""], ["A102", "Address issue", "", "INITIATED", "5 Oct 2026", "", "", ""]]),
    });
    expect(again.summary.imported).toMatchObject({ updated: 0, created: 0 });
    expect(await everything()).toEqual(before);
  });

  it("never wipes a reason with a blank, replaces it when a later report gives another, and leaves an existing one alone when asked to", async () => {
    await importFile(tenant, { ...NDR, fileName: "ndr-blank.csv", content: toCsv(NDR_HEADER, [["A100", "", "", "INITIATED", "6 Oct 2026", "", "", ""]]) });
    expect(await reasonOf("A100")).toBe("Rejected by customer");
    await importFile(tenant, { ...NDR, fileName: "ndr-keep.csv", strategy: "skip_existing", content: toCsv(NDR_HEADER, [["A100", "Customer not available", "", "INITIATED", "7 Oct 2026", "", "", ""]]) });
    expect(await reasonOf("A100")).toBe("Rejected by customer");
    await importFile(tenant, { ...NDR, fileName: "ndr-change.csv", content: toCsv(NDR_HEADER, [["A100", "Customer not available", "", "INITIATED", "8 Oct 2026", "", "", ""]]) });
    expect(await reasonOf("A100")).toBe("Customer not available");
  });

  it("leaves out a parcel the shipments report doesn't have, and says which, instead of inventing one", async () => {
    const parcels = await db.shipment.count({ where: { businessId: tenant.businessId } });
    const result = await importFile(tenant, { ...NDR, fileName: "ndr-unknown.csv", content: toCsv(NDR_HEADER, [["ZZZ999", "Address issue", "", "INITIATED", "5 Oct 2026", "", "", ""]]) });
    expect(await db.shipment.count({ where: { businessId: tenant.businessId } })).toBe(parcels);
    expect(result.summary.imported?.skipped).toBe(1);
    expect(JSON.stringify(result.summary.imported?.problems)).toMatch(/ZZZ999 isn't in the shipments imported yet/);
  });

  it("rolls back exactly: the parcels are as they were before the report", async () => {
    const before = await everything();
    const result = await importFile(tenant, { ...NDR, fileName: "ndr-undo.csv", content: toCsv(NDR_HEADER, [["A104", "Exception", "", "INITIATED", "9 Oct 2026", "", "", ""], ["A101", "Customer not available", "", "INITIATED", "9 Oct 2026", "", "", ""]]) });
    expect(result.summary.imported).toMatchObject({ updated: 2 });
    expect(await reasonOf("A104")).toBe("Exception");
    await rollback(tenant, result.importId);
    expect(await everything()).toEqual(before);
  });
});
