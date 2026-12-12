// GoKwik's abandoned-cart report against the real database: parsing, nothing personal kept, the channel from the utm tags, safe to read twice, the figures, brands kept apart.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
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
    const text = JSON.stringify(rows);
    for (const secret of ["Asha", "Some Street", "9999999999", "example.com", "SECRET"]) expect(text).not.toContain(secret);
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
    expect(await saveAbandonedCarts(db, a.businessId, rows)).toEqual({ created: 2, updated: 0 });
    expect(await saveAbandonedCarts(db, a.businessId, rows)).toEqual({ created: 0, updated: 2 });
    expect(await db.abandonedCart.count({ where: { businessId: a.businessId } })).toBe(2);
  });
  it("totals the carts and groups them by step, and another brand sees none", async () => {
    const s = await abandonedSummary(a.businessId, w);
    expect(s).toMatchObject({ carts: 2, value: 800, avgValue: 400, withDiscount: 1, highRisk: 1 });
    expect((await abandonedBy(a.businessId, w, "stage")).map((x) => x.key).sort()).toEqual(["Login OTP Page", "Payment Page"]);
    expect((await abandonedSummary(b.businessId, w)).carts).toBe(0);
  });
});
