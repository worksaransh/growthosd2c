// The cohort table's SQL against real rows: who is in which cohort (by the first order that stood, in the business's time zone), who ordered again in which
// month, what they paid after refunds, and that cancelled orders and buyers with no identity are left out.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { cohortTable } from "./cohorts";

const TZ = "Asia/Kolkata";
let seq = 0;

async function order(tenant: Tenant, customerId: string | null, at: string, total: number, extra: { cancelled?: boolean; refunded?: number } = {}) {
  seq += 1;
  await db.order.create({
    data: {
      businessId: tenant.businessId,
      shopifyOrderId: `c-${seq}`,
      orderNumber: `#${seq}`,
      customerId,
      orderDate: new Date(at),
      financialStatus: "paid",
      fulfillmentStatus: "fulfilled",
      currency: "INR",
      subtotal: total,
      total,
      refundedTotal: extra.refunded ?? 0,
      cancelledAt: extra.cancelled ? new Date(at) : null,
    },
  });
}

describe("cohort table (database)", () => {
  let tenant: Tenant;
  beforeAll(async () => {
    tenant = await createTenant("cohorts");
    const make = async (id: string) => (await db.customer.create({ data: { businessId: tenant.businessId, shopifyCustomerId: id, email: `${id}@example.com` } })).id;
    const [a, b, c, d] = [await make("a"), await make("b"), await make("c"), await make("d")];
    // a: first order 10 Aug, again 20 Sep (inside 60 days), again 5 Oct.
    await order(tenant, a, "2026-08-10T06:00:00Z", 1000);
    await order(tenant, a, "2026-09-20T06:00:00Z", 500, { refunded: 100 });
    await order(tenant, a, "2026-10-05T06:00:00Z", 300);
    // b: first order 31 Aug 20:00 UTC = 1 Sep 01:30 in India: belongs to the September cohort, not August.
    await order(tenant, b, "2026-08-31T20:00:00Z", 800);
    // c: a cancelled first order does not count; the real first order is 12 Sep.
    await order(tenant, c, "2026-08-15T06:00:00Z", 999, { cancelled: true });
    await order(tenant, c, "2026-09-12T06:00:00Z", 400);
    // d: first order Aug, second order 100 days later (outside 60 and 90 days).
    await order(tenant, d, "2026-08-02T06:00:00Z", 700);
    await order(tenant, d, "2026-11-10T06:00:00Z", 700);
    // An order with no buyer identity is counted apart, never in a cohort.
    await order(tenant, null, "2026-09-01T06:00:00Z", 250);
  });

  it("puts each customer in the month of their first order that stood, in the business's time zone", async () => {
    const { rows, anonymousOrders } = await cohortTable(tenant.businessId, TZ, "2026-12-20");
    expect(rows.map((row) => [row.cohort, row.size])).toEqual([
      ["2026-08", 2],
      ["2026-09", 2],
    ]);
    expect(anonymousOrders).toBe(1);
  });

  it("counts who ordered again in which month and what they paid after refunds", async () => {
    const { rows } = await cohortTable(tenant.businessId, TZ, "2026-12-20");
    const august = rows.find((row) => row.cohort === "2026-08")!;
    // a and d are the August cohort. Month 0: both. Month 1 (Sep): a. Month 2 (Oct): a. Month 3 (Nov): d.
    expect(august.retention.slice(0, 4)).toEqual([100, 50, 50, 50]);
    // Paid per customer, cumulative: (1000+700)/2, then + (500-100), then + 300, then + 700.
    expect(august.paidPerCustomer.slice(0, 4)).toEqual([850, 1050, 1200, 1550]);
    const september = rows.find((row) => row.cohort === "2026-09")!;
    expect(september.retention[0]).toBe(100);
    expect(september.paidPerCustomer[0]).toBe(600);
  });

  it("works out the second order within 60 and 90 days only for cohorts that have had that long", async () => {
    const { rows } = await cohortTable(tenant.businessId, TZ, "2026-12-20");
    const august = rows.find((row) => row.cohort === "2026-08")!;
    // a's second order is 41 days after the first; d's is 100 days after: 1 of 2 within 60 days, still 1 of 2 within 90.
    expect(august.repeat60).toBe(50);
    expect(august.repeat90).toBe(50);
    const early = await cohortTable(tenant.businessId, TZ, "2026-10-15");
    expect(early.rows.find((row) => row.cohort === "2026-09")?.repeat60).toBeNull();
  });
});
