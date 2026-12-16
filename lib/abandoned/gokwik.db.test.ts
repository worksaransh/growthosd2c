// GoKwik's abandoned-cart report against the real database: parsing, nothing personal kept, the channel from the utm tags, safe to read twice, the figures, brands kept apart.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { leadBoard, leadHistory, logCall, tabOf } from "@/lib/leads/leads";
import { abandonedBy, abandonedSummary } from "@/lib/metrics/abandoned";
import { windowOf } from "@/lib/metrics/period";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { parseAbandonedCarts, saveAbandonedCarts } from "./gokwik";

let a: Tenant, b: Tenant;
const H = "S.no,ID,Created At,Updated At,Customer Name,Customer Address,Phone Number,Email ID,Line items,Variant title,Abandoned Cart Link,Amount,Discount Total,Drop Stage,Utm Source,Utm Campaign,Utm Medium,Discount Code,Origin Referrer,Landing Page,Risk Flag,Customer Type - Gokwik\n";
const CSV = H +
  "1,C1,10/11/2026 10:00 AM,10/11/2026 10:05 AM,Asha Rao,12 Some Street,9999999999,asha@example.com,#Pen*1,Pen,https://x.com?mrid=SECRET,500.00,50.00,Payment Page,facebook,Spring,Instagram_Feed,SAVE,https://instagram.com/,/products/pen,High Risk,new\n" +
  "2,C2,11/11/2026 10:00 AM,,Ravi,,8888888888,,#Ink*1,Ink,https://x.com?mrid=S2,300.00,0.00,Login OTP Page,direct,NA,,,blank,/,Low Risk,repeat\n" +
  "3,C3,,,x,,,,,,,100.00,0,,,,,,,,,\n" +
  "4,C4,11/11/2026 11:00 AM,,x,,,,,Ink,,0.00,0,Payment Page,,,,,,,,\n";

beforeAll(async () => {
  a = await createTenant("abandoned-a");
  b = await createTenant("abandoned-b");
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

describe("parsing", () => {
  it("keeps what the screen needs, skips rows with no id, time or value, and nothing personal", () => {
    const { rows, skipped } = parseAbandonedCarts(CSV);
    expect(skipped).toBe(2);
    expect(rows.map((r) => [r.id, r.amount, r.dropStage, r.utmCampaign])).toEqual([["C1", 500, "Payment Page", "Spring"], ["C2", 300, "Login OTP Page", null]]);
    // The address and the cart link are never read into a row at all.
    const text = JSON.stringify(rows);
    for (const secret of ["Some Street", "SECRET"]) expect(text).not.toContain(secret);
  });
  it("names the channel from the utm tags, a Meta placement included", () => {
    const { rows } = parseAbandonedCarts(CSV);
    expect(rows[0].channel).toBe("Meta ads");
    expect(rows[1].channel).toBe("Direct");
  });
});

describe("saving and the figures", () => {
  const w = windowOf({ from: "2026-11-01", to: "2026-11-30" }, "Asia/Kolkata");
  it("saves, and reading the same report again changes nothing", async () => {
    const { rows } = parseAbandonedCarts(CSV);
    expect(await saveAbandonedCarts(db, a.businessId, rows)).toEqual({ created: 2, updated: 0, leads: 2 });
    expect(await saveAbandonedCarts(db, a.businessId, rows)).toEqual({ created: 0, updated: 2, leads: 2 });
    // The cart rows keep only fingerprints; the name and phone are in the sales list alone.
    expect(JSON.stringify(await db.abandonedCart.findMany({ where: { businessId: a.businessId } }))).not.toMatch(/Asha|9999999999|example\.com/);
    expect(await db.cartLead.count({ where: { businessId: a.businessId } })).toBe(2);
    expect(await db.abandonedCart.count({ where: { businessId: a.businessId } })).toBe(2);
  });
  it("totals the carts and groups them by step, and another brand sees none", async () => {
    const s = await abandonedSummary(a.businessId, w);
    expect(s).toMatchObject({ carts: 2, value: 800, avgValue: 400, withDiscount: 1, highRisk: 1 });
    expect((await abandonedBy(a.businessId, w, "stage")).map((x) => x.key).sort()).toEqual(["Login OTP Page", "Payment Page"]);
    expect((await abandonedSummary(b.businessId, w)).carts).toBe(0);
  });
});

describe("the sales call list", () => {
  const w = windowOf({ from: "2026-11-01", to: "2026-11-30" }, "Asia/Kolkata");
  const now = new Date("2026-11-20T00:00:00Z");
  const actor = (t: Tenant, permissions: string[]) => ({ id: t.userId, businessId: t.businessId, brands: [], email: "x@y.z", name: "Caller", roles: ["Sales"], permissions, mustChangePassword: false, twoStepEnabled: false }) as never;

  it("makes one lead per buyer with the contact the report gave", async () => {
    const lead = await db.cartLead.findFirst({ where: { businessId: a.businessId, phone: "9999999999" } });
    expect(lead).toMatchObject({ name: "Asha Rao", email: "asha@example.com", status: "new", attempts: 0 });
    expect((await leadBoard(a.businessId, w, "todo", now)).counts.todo).toBe(2);
  });
  it("logs a call, keeps the history and moves the lead between lists", async () => {
    const lead = (await db.cartLead.findFirst({ where: { businessId: a.businessId, phone: "9999999999" } }))!;
    await logCall(actor(a, ["work.leads"]), { leadId: lead.id, status: "callback", note: "Busy, try evening", followUpOn: "2026-11-19" });
    const board = await leadBoard(a.businessId, w, "callbacks", now);
    expect(board.rows.map((r) => [r.phone, r.status, r.attempts, r.note])).toEqual([["9999999999", "callback", 1, "Busy, try evening"]]);
    expect((await leadHistory(a.businessId, lead.id)).map((h) => h.status)).toEqual(["callback"]);
  });
  it("needs a date for a call-back, a known status, and the right permission", async () => {
    const lead = (await db.cartLead.findFirst({ where: { businessId: a.businessId, phone: "8888888888" } }))!;
    await expect(logCall(actor(a, ["work.leads"]), { leadId: lead.id, status: "callback" })).rejects.toThrow(/when to call back/);
    await expect(logCall(actor(a, ["work.leads"]), { leadId: lead.id, status: "bought" })).rejects.toThrow();
    await expect(logCall(actor(a, ["view.revenue"]), { leadId: lead.id, status: "no_answer" })).rejects.toThrow(/can't log calls/);
  });
  it("will not touch another brand's lead", async () => {
    const lead = (await db.cartLead.findFirst({ where: { businessId: a.businessId } }))!;
    await expect(logCall(actor(b, ["work.leads"]), { leadId: lead.id, status: "no_answer" })).rejects.toThrow(/isn't in this brand/);
  });
  it("moves a lead to Ordered once that buyer has an order after the cart", async () => {
    const c = await db.customer.create({ data: { businessId: a.businessId, shopifyCustomerId: "cust-asha", phone: "+91 99999 99999", name: "Asha" } });
    await db.order.create({ data: { businessId: a.businessId, shopifyOrderId: "o1", orderNumber: "#1", customerId: c.id, orderDate: new Date(Date.now() + 3_600_000), financialStatus: "paid", fulfillmentStatus: "unfulfilled", currency: "INR", subtotal: 500, total: 450 } });
    const won = await leadBoard(a.businessId, w, "won", now);
    expect(won.rows.map((r) => r.phone)).toEqual(["9999999999"]);
    expect(won.wonAfterCall).toBe(1);
    expect((await leadBoard(a.businessId, w, "callbacks", now)).counts.callbacks).toBe(0);
  });
});

describe("tabOf", () => {
  const now = new Date("2026-11-20T00:00:00Z");
  it("sorts a lead into one list", () => {
    expect(tabOf({ status: "new", orderedAt: null, nextFollowUpAt: null }, now)).toBe("todo");
    expect(tabOf({ status: "no_answer", orderedAt: null, nextFollowUpAt: new Date("2026-11-19T00:00:00Z") }, now)).toBe("callbacks");
    expect(tabOf({ status: "no_answer", orderedAt: null, nextFollowUpAt: new Date("2026-11-25T00:00:00Z") }, now)).toBe("todo");
    expect(tabOf({ status: "interested", orderedAt: null, nextFollowUpAt: null }, now)).toBe("interested");
    expect(tabOf({ status: "not_interested", orderedAt: null, nextFollowUpAt: null }, now)).toBe("closed");
    expect(tabOf({ status: "callback", orderedAt: new Date(), nextFollowUpAt: null }, now)).toBe("won");
  });
});
