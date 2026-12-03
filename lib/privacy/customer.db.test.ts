import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { eraseCustomer, exportCustomerData } from "./customer";

let a: Tenant, b: Tenant;
beforeAll(async () => {
  a = await createTenant("privacy-a");
  b = await createTenant("privacy-b");
  for (const [t, sid] of [[a, "c1"], [b, "c9"]] as const) {
    const c = await db.customer.create({ data: { businessId: t.businessId, shopifyCustomerId: sid, email: "Pat@Example.com", name: "Pat", phone: "9999900000" } });
    await db.order.create({ data: { businessId: t.businessId, shopifyOrderId: `o-${sid}`, orderNumber: "#1", customerId: c.id, orderDate: new Date(), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: 100, total: 100, shippingCity: "Pune", shippingPincode: "411001" } });
  }
});
afterAll(async () => { await a.dispose(); await b.dispose(); });

describe("customer privacy", () => {
  it("exports one brand's data only, matching email without case", async () => {
    const out = await exportCustomerData(db, a.businessId, "pat@example.com");
    expect(out.customers).toHaveLength(1);
    expect(out.orders[0].shippingCity).toBe("Pune");
  });
  it("erases identity and delivery place but keeps the order's money, and leaves other brands alone", async () => {
    const r = await eraseCustomer(db, a.businessId, "pat@example.com", a.userId);
    expect(r.customers).toBe(1);
    const c = await db.customer.findFirstOrThrow({ where: { businessId: a.businessId } });
    expect([c.email, c.name, c.phone]).toEqual([null, null, null]);
    const o = await db.order.findFirstOrThrow({ where: { businessId: a.businessId } });
    expect(o.shippingCity).toBeNull();
    expect(Number(o.total)).toBe(100);
    const other = await db.customer.findFirstOrThrow({ where: { businessId: b.businessId } });
    expect(other.email).toBe("Pat@Example.com");
  });
});
