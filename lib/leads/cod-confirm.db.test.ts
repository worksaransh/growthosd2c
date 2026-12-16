import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { codBoard, logOrderCall, tabOfOrder } from "./cod-confirm";
import { insideCallingHours } from "./calling-hours";

describe("tabOfOrder", () => {
  const now = new Date("2026-12-14T10:00:00Z");
  it("sorts calls into lists", () => {
    expect(tabOfOrder(null, null, now)).toBe("todo");
    expect(tabOfOrder("confirmed", null, now)).toBe("done");
    expect(tabOfOrder("no_answer", null, now)).toBe("todo");
    expect(tabOfOrder("callback", new Date("2026-12-15T00:00:00Z"), now)).toBe("followup");
    expect(tabOfOrder("callback", new Date("2026-12-13T00:00:00Z"), now)).toBe("todo");
  });
});

describe("calling hours", () => {
  it("allows 9 AM to 9 PM India time only", () => {
    expect(insideCallingHours(new Date("2026-12-14T04:00:00Z"))).toBe(true); // 09:30 IST
    expect(insideCallingHours(new Date("2026-12-14T15:29:00Z"))).toBe(true); // 20:59 IST
    expect(insideCallingHours(new Date("2026-12-14T16:00:00Z"))).toBe(false); // 21:30 IST
    expect(insideCallingHours(new Date("2026-12-14T02:00:00Z"))).toBe(false); // 07:30 IST
  });
});

describe("COD confirm list", () => {
  let t: Tenant;
  beforeAll(async () => { t = await createTenant("cod-confirm"); });
  afterAll(async () => { await t.dispose(); await db.$disconnect(); });
  const actor = () => ({ id: t.userId, businessId: t.businessId, brands: [], email: "x@y.z", name: "Caller", roles: ["Sales"], permissions: ["work.leads"], mustChangePassword: false, twoStepEnabled: false }) as never;

  it("lists unshipped COD orders and drops ones that are confirmed", async () => {
    const mk = (n: string, extra: object = {}) => db.order.create({ data: { businessId: t.businessId, shopifyOrderId: `s${n}`, orderNumber: `#${n}`, orderDate: new Date(Date.now() - 3_600_000), financialStatus: "pending", fulfillmentStatus: "unfulfilled", currency: "INR", subtotal: 500, total: 500, paymentType: "cod", ...extra } });
    const a = await mk("1"); await mk("2", { paymentType: "prepaid" }); await mk("3", { trackingNumbers: "AWB1" });
    const now = new Date();
    let board = await codBoard(t.businessId, 7, "todo", true, now);
    expect(board.rows.map((r) => r.id)).toEqual([a.id]);
    await logOrderCall(actor(), { orderId: a.id, outcome: "confirmed", note: "ok" });
    board = await codBoard(t.businessId, 7, "todo", true, now);
    expect(board.rows).toHaveLength(0);
    expect((await codBoard(t.businessId, 7, "done", true, now)).rows).toHaveLength(1);
    await expect(logOrderCall(actor(), { orderId: a.id, outcome: "callback" })).rejects.toThrow(/when to call back/);
  });
});
