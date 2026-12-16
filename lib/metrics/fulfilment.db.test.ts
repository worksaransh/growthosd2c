// The warehouse, courier-company and air/surface splits against the real database, with parcels whose answers are known by construction.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { shipmentsBy } from "./operations";
import { windowOf } from "./period";

let a: Tenant, b: Tenant;
const w = windowOf({ from: "2026-11-01", to: "2026-11-30" }, "Asia/Kolkata");
const at = new Date("2026-11-10T06:00:00Z");

async function parcel(t: Tenant, awb: string, courier: string, status: "delivered" | "rto" | "in_transit", warehouseName: string | null) {
  await db.shipment.create({ data: { businessId: t.businessId, awb, courier, status, warehouseName, shippedAt: at, deliveredAt: status === "delivered" ? new Date("2026-11-13T06:00:00Z") : null, rtoAt: status === "rto" ? new Date("2026-11-14T06:00:00Z") : null } });
}

beforeAll(async () => {
  a = await createTenant("fulfilment-a");
  b = await createTenant("fulfilment-b");
  await parcel(a, "1", "Xpressbees_FWD_AIR_REG", "delivered", "Prozo Gurgaon");
  await parcel(a, "2", "Xpressbees_FWD_AIR_REG", "rto", "Prozo Gurgaon");
  await parcel(a, "3", "Xpressbees_FWD_SURFACE_REG", "delivered", "Prozo Gurgaon");
  await parcel(a, "4", "Delhivery_FWD_AIR_REG", "delivered", "Prozo Gurgaon");
  await parcel(a, "5", "Delhivery", "in_transit", null);
  await parcel(b, "9", "Xpressbees_FWD_AIR_REG", "delivered", "Other warehouse");
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

const keys = (rows: { key: string; shipments: number }[]) => Object.fromEntries(rows.map((r) => [r.key, r.shipments]));

describe("fulfilment splits", () => {
  it("groups every service name of one courier company together", async () => {
    expect(keys(await shipmentsBy(a.businessId, w, "courier_company"))).toEqual({ Xpressbees: 3, Delhivery: 2 });
  });
  it("splits air from surface, and says 'Not stated' for a name with no mode", async () => {
    expect(keys(await shipmentsBy(a.businessId, w, "service_mode"))).toEqual({ Air: 3, Surface: 1, "Not stated": 1 });
  });
  it("groups by warehouse, with a parcel that names none as 'Not stated'", async () => {
    expect(keys(await shipmentsBy(a.businessId, w, "warehouse"))).toEqual({ "Prozo Gurgaon": 4, "Not stated": 1 });
  });
  it("carries the RTO and delivered counts per courier company", async () => {
    const x = (await shipmentsBy(a.businessId, w, "courier_company")).find((r) => r.key === "Xpressbees")!;
    expect(x).toMatchObject({ shipments: 3, delivered: 2, rto: 1 });
  });
  it("never shows another brand's parcels", async () => {
    expect(keys(await shipmentsBy(b.businessId, w, "warehouse"))).toEqual({ "Other warehouse": 1 });
  });
});
