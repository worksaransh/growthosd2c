import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { couponTable } from "./coupons";
import { geographyByState, worstPincodes } from "./geography";

// The queries are exercised against the real database in coupons-geo.db.test.ts; here we only check the modules load and export what the screens use.
describe("coupons and geography modules", () => {
  it("export their queries", () => {
    expect(typeof couponTable).toBe("function");
    expect(typeof geographyByState).toBe("function");
    expect(typeof worstPincodes).toBe("function");
    expect(Prisma.sql).toBeTypeOf("function");
  });
});
