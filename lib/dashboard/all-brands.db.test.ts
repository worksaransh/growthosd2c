// The All brands screen against the database: each brand is read with the person's own role in THAT brand, so a brand where their role has no revenue access
// shows nothing (never its figures), figures are the brand's own, and one brand's orders never leak into another's row.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { allBrands } from "./all-brands";

let seq = 0;
async function order(businessId: string, at: string, total: number) {
  seq += 1;
  await db.order.create({
    data: { businessId, shopifyOrderId: `ab-${seq}`, orderNumber: `#${seq}`, orderDate: new Date(at), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: total, total },
  });
  await db.orderItem.create({ data: { orderId: (await db.order.findFirstOrThrow({ where: { businessId, shopifyOrderId: `ab-${seq}` } })).id, quantity: 1, unitPrice: total, total } });
}

describe("all brands (database)", () => {
  let a: Tenant;
  let b: Tenant;
  const range = { from: "2026-10-01", to: "2026-10-31" };
  const compare = { from: "2026-09-01", to: "2026-09-30" };

  beforeAll(async () => {
    a = await createTenant("allbrands-a");
    b = await createTenant("allbrands-b");
    const sees = await db.role.create({ data: { name: "Sees revenue", businessId: a.businessId, permissions: ["view.revenue", "view.marketing"] } });
    const blind = await db.role.create({ data: { name: "No revenue", businessId: b.businessId, permissions: ["view.inventory"] } });
    await db.userRole.create({ data: { userId: a.userId, businessId: a.businessId, roleId: sees.id } });
    // The same person is also in brand B, with a role that has no revenue access there.
    await db.userRole.create({ data: { userId: a.userId, businessId: b.businessId, roleId: blind.id } });
    await order(a.businessId, "2026-10-05T06:00:00Z", 1000);
    await order(a.businessId, "2026-10-20T06:00:00Z", 500);
    await order(b.businessId, "2026-10-06T06:00:00Z", 9999);
  });
  afterAll(async () => {
    await db.userRole.deleteMany({ where: { businessId: { in: [a.businessId, b.businessId] } } });
    await db.role.deleteMany({ where: { businessId: { in: [a.businessId, b.businessId] } } });
    await a.dispose();
    await b.dispose();
  });

  it("shows each brand its own figures, and nothing where the person's role there has no revenue access", async () => {
    const rows = await allBrands(a.userId, [{ id: a.businessId, name: "A" }, { id: b.businessId, name: "B" }], range, compare);
    const rowA = rows.find((row) => row.brand.id === a.businessId)!;
    const rowB = rows.find((row) => row.brand.id === b.businessId)!;
    expect(rowA.orders).toBe(2);
    expect(rowA.netRevenue).toBe(1500);
    expect(rowA.aov).toBe(750);
    expect(rowA.adSpend).toBeNull();
    // Brand B has an order worth 9,999 in the period, and the person must not see it.
    expect(rowB.netRevenue).toBeNull();
    expect(rowB.orders).toBeNull();
    expect(rowB.covered).toBeNull();
  });
});
