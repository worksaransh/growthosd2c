import { describe, expect, it } from "vitest";
import { brandChip, brandInitials, pickActiveBrand } from "./brand";
import { canManageSignIn, type BrandStanding } from "./rules";

const A = { id: "brand-a", name: "Brand B India" };
const B = { id: "brand-b", name: "Company" };
const C = { id: "brand-c", name: "Brand A" };

describe("which brand a request is for", () => {
  it("uses the brand the person picked, when they still belong to it", () => {
    expect(pickActiveBrand([A, B, C], "brand-b", "brand-a")).toEqual(B);
  });

  it("falls back to the brand the account was made in, then to the first one, when the pick is missing or not theirs", () => {
    expect(pickActiveBrand([A, B], null, "brand-b")).toEqual(B);
    expect(pickActiveBrand([A, B], undefined, "brand-b")).toEqual(B);
    // A made-up or out-of-date value (a brand they were removed from, or one that never was theirs) changes nothing.
    expect(pickActiveBrand([A, B], "brand-c", "brand-b")).toEqual(B);
    expect(pickActiveBrand([A, B], "", "brand-b")).toEqual(B);
    expect(pickActiveBrand([B, C], "someone-elses", "brand-a")).toEqual(B); // home brand gone too: the first they have
  });

  it("is nothing when they belong to no brand", () => {
    expect(pickActiveBrand([], "brand-a", "brand-a")).toBeNull();
  });
});

describe("a brand's chip", () => {
  it("is the same colour for the same brand every time, and always a known one", () => {
    const chips = new Set(["accent", "good", "warning", "serious", "critical", "ink"]);
    for (const id of ["brand-a", "brand-b", "cmv4woerr0000bonhukscaeh9", "", "x"]) {
      expect(brandChip(id)).toBe(brandChip(id));
      expect(chips.has(brandChip(id))).toBe(true);
    }
  });

  it("shows the first letters of the name", () => {
    expect(brandInitials("Brand B India")).toBe("BB");
    expect(brandInitials("Company")).toBe("CO");
    expect(brandInitials("  brand-a   pens  ")).toBe("BP");
    expect(brandInitials("a")).toBe("A");
    expect(brandInitials("")).toBe("?");
    expect(brandInitials("   ")).toBe("?");
  });
});

describe("changing a password, authenticator or pause for someone in several brands", () => {
  const standing = (over: Partial<BrandStanding> = {}): BrandStanding => ({ businessId: "other", actorCanManage: true, actorIsOwner: false, targetIsOwner: false, ...over });

  it("is allowed for someone in no other brand: nothing outside this brand is affected", () => {
    expect(canManageSignIn([])).toEqual({ ok: true });
  });

  it("is allowed when the person asking could do it in every other brand too", () => {
    expect(canManageSignIn([standing(), standing({ businessId: "third" })])).toEqual({ ok: true });
    expect(canManageSignIn([standing({ targetIsOwner: true, actorIsOwner: true })])).toEqual({ ok: true });
  });

  it("is refused when the person asking has no say in one of the other brands", () => {
    const refusal = canManageSignIn([standing(), standing({ businessId: "third", actorCanManage: false })]);
    expect(refusal.ok).toBe(false);
  });

  it("is refused when the person is an Owner somewhere the person asking is not: an Admin can't take over an Owner's account through another brand", () => {
    const refusal = canManageSignIn([standing({ targetIsOwner: true, actorIsOwner: false })]);
    expect(refusal).toMatchObject({ ok: false });
    if (!refusal.ok) {
      expect(refusal.reason).toMatch(/other brands you don't manage/);
      // It says nothing about which brands or who owns them.
      expect(refusal.reason).not.toMatch(/third|brand-[a-z]/);
    }
  });
});
