import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { codAgeing, codByCourier, codCash, oldestWaiting } from "./cod-cash";
import { slaBy, slaTotals, stuckParcels } from "./sla";

let a: Tenant;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const w = { start: ago(60), end: new Date(Date.now() + DAY) };
const parcel = (awb: string, extra: Record<string, unknown>) => db.shipment.create({ data: { businessId: a.businessId, awb, courier: "Xpressbees", status: "delivered", paymentType: "cod", ...extra } });

beforeAll(async () => {
  a = await createTenant("sla-cod");
  // ROI promise is 6 days, LOCAL 2.
  await parcel("A", { zone: "ROI", shippedAt: ago(25), deliveredAt: ago(20), codAmount: 500 }); // 5 days: on time, waiting 20 days
  await parcel("B", { zone: "ROI", shippedAt: ago(18), deliveredAt: ago(10), codAmount: 300 }); // 8 days: late, waiting 10 days
  await parcel("E", { zone: "ROI", shippedAt: ago(8), deliveredAt: ago(5), codAmount: 200, codRemittedAt: ago(1) }); // 3 days: on time, paid
  await parcel("C", { zone: "LOCAL", status: "in_transit", shippedAt: ago(10), paymentType: "prepaid" }); // 10 days out, promise 2: late
  await parcel("D", { zone: "ROI", status: "in_transit", shippedAt: ago(2), paymentType: "prepaid" }); // 2 days out, promise 6: not late
});
afterAll(() => a.dispose());

describe("delivery promise", () => {
  it("judges delivered parcels against the zone's promised days and counts late parcels still on the way", async () => {
    expect(await slaTotals(a.businessId, w)).toMatchObject({ parcels: 5, delivered: 3, onTime: 2, late: 1 });
  });
  it("splits by zone", async () => {
    const zones = await slaBy(a.businessId, w, "zone");
    expect(zones.find((z) => z.key === "ROI")).toMatchObject({ parcels: 4, delivered: 3, onTime: 2, late: 0 });
    expect(zones.find((z) => z.key === "LOCAL")).toMatchObject({ parcels: 1, delivered: 0, late: 1 });
  });
  it("lists only parcels past their promise", async () => {
    expect((await stuckParcels(a.businessId, w)).map((p) => p.awb)).toEqual(["C"]);
  });
});

describe("COD cash", () => {
  it("separates cash with a remittance date from cash still waiting", async () => {
    expect(await codCash(a.businessId, w)).toMatchObject({ parcels: 3, collected: 1000, remitted: 200, remittedParcels: 1, waiting: 800, waitingParcels: 2 });
  });
  it("ages the waiting cash by days since delivery", async () => {
    expect(await codAgeing(a.businessId, w)).toEqual([
      { bucket: "8-15 days", parcels: 1, cash: 300 },
      { bucket: "16-30 days", parcels: 1, cash: 500 },
    ]);
  });
  it("totals waiting cash per courier and lists the oldest parcel first", async () => {
    expect(await codByCourier(a.businessId, w)).toEqual([expect.objectContaining({ courier: "Xpressbees", parcels: 2, cash: 800, olderThan15: 500 })]);
    expect((await oldestWaiting(a.businessId, w)).map((p) => p.awb)).toEqual(["A", "B"]);
  });
});
