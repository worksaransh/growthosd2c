import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/date-range";
import { makeRng } from "@/lib/samples/rng";
import { isWellFormed, planSetFrom, ruleOn, seriesKeyOf, type StoredRule } from "./series";

const rule = (id: string, from: string, to: string | null, value: number, amountType: "fixed" | "percentage" = "fixed"): StoredRule => ({
  id,
  costType: "cogs",
  scope: "sku",
  scopeRef: "PEN-1",
  amountType,
  value,
  effectiveFrom: from,
  effectiveTo: to,
});

/** Applies a plan to a list of rules the way the service does. */
function apply(series: StoredRule[], plan: ReturnType<typeof planSetFrom>, nextId: string): StoredRule[] {
  const updated = series.map((existing) => {
    const change = plan.updates.find((update) => update.id === existing.id);
    return change ? { ...existing, ...change.data } : existing;
  });
  return plan.create ? [...updated, { ...rule(nextId, plan.create.effectiveFrom, plan.create.effectiveTo, plan.create.value, plan.create.amountType) }] : updated;
}

describe("which series a rule belongs to", () => {
  it("is the cost type, the scope and the SKU or channel, ignoring case and spaces", () => {
    expect(seriesKeyOf({ costType: "cogs", scope: "sku", scopeRef: " Pen-1 " })).toBe(seriesKeyOf({ costType: "cogs", scope: "sku", scopeRef: "pen-1" }));
    expect(seriesKeyOf({ costType: "cogs", scope: "sku", scopeRef: "A" })).not.toBe(seriesKeyOf({ costType: "cogs", scope: "sku", scopeRef: "B" }));
    expect(seriesKeyOf({ costType: "packaging", scope: "global", scopeRef: null })).not.toBe(seriesKeyOf({ costType: "other", scope: "global", scopeRef: null }));
  });
});

describe("which rule applied on a day", () => {
  const series = [rule("a", "2026-01-01", "2026-03-31", 10), rule("b", "2026-04-01", null, 12)];

  it("finds the stretch that covers the day, both ends included", () => {
    expect(ruleOn(series, "2026-01-01")?.id).toBe("a");
    expect(ruleOn(series, "2026-03-31")?.id).toBe("a");
    expect(ruleOn(series, "2026-04-01")?.id).toBe("b");
    expect(ruleOn(series, "2030-01-01")?.id).toBe("b");
  });

  it("finds nothing before the first stretch, or in a gap", () => {
    expect(ruleOn(series, "2025-12-31")).toBeNull();
    expect(ruleOn([rule("a", "2026-01-01", "2026-01-31", 10), rule("b", "2026-03-01", null, 12)], "2026-02-10")).toBeNull();
  });
});

describe("setting a cost from a date", () => {
  it("starts a series when there is none", () => {
    expect(planSetFrom([], "2000-01-01", { amountType: "fixed", value: 62 })).toEqual({
      updates: [],
      create: { amountType: "fixed", value: 62, effectiveFrom: "2000-01-01", effectiveTo: null },
    });
  });

  it("ends the current stretch the day before and starts the new amount", () => {
    const plan = planSetFrom([rule("a", "2000-01-01", null, 62)], "2026-11-01", { amountType: "fixed", value: 70 });
    expect(plan.updates).toEqual([{ id: "a", data: { effectiveTo: "2026-10-31" } }]);
    expect(plan.create).toEqual({ amountType: "fixed", value: 70, effectiveFrom: "2026-11-01", effectiveTo: null });
  });

  it("corrects a stretch in place when the date is the day it started", () => {
    const plan = planSetFrom([rule("a", "2026-01-01", null, 62)], "2026-01-01", { amountType: "fixed", value: 60 });
    expect(plan.updates).toEqual([{ id: "a", data: { amountType: "fixed", value: 60, effectiveTo: null } }]);
    expect(plan.create).toBeNull();
  });

  it("does nothing when the cost is already that on that day", () => {
    expect(planSetFrom([rule("a", "2000-01-01", null, 62)], "2026-11-01", { amountType: "fixed", value: 62 })).toEqual({ updates: [], create: null });
    expect(planSetFrom([rule("a", "2000-01-01", null, 62)], "2026-11-01", { amountType: "fixed", value: 62.00001 })).toEqual({ updates: [], create: null });
  });

  it("treats a rupee amount and a percentage as different even when the numbers match", () => {
    const plan = planSetFrom([rule("a", "2000-01-01", null, 5)], "2026-11-01", { amountType: "percentage", value: 5 });
    expect(plan.create?.amountType).toBe("percentage");
  });

  it("runs the new amount up to the next stretch and leaves that one alone", () => {
    const series = [rule("a", "2026-01-01", "2026-03-31", 10), rule("b", "2026-07-01", null, 14)];
    const plan = planSetFrom(series, "2026-04-01", { amountType: "fixed", value: 12 });
    expect(plan.updates).toEqual([]);
    expect(plan.create).toEqual({ amountType: "fixed", value: 12, effectiveFrom: "2026-04-01", effectiveTo: "2026-06-30" });
  });

  it("puts a stretch in front of the first one, ending the day before it", () => {
    const plan = planSetFrom([rule("a", "2026-05-01", null, 20)], "2026-02-01", { amountType: "fixed", value: 18 });
    expect(plan.create).toEqual({ amountType: "fixed", value: 18, effectiveFrom: "2026-02-01", effectiveTo: "2026-04-30" });
  });

  it("carries the stretch before on, rather than splitting, when the amount is the same", () => {
    const plan = planSetFrom([rule("a", "2026-01-01", "2026-03-31", 10)], "2026-04-01", { amountType: "fixed", value: 10 });
    expect(plan).toEqual({ updates: [{ id: "a", data: { effectiveTo: null } }], create: null });
  });

  it("fills a gap that follows a stretch holding the same amount", () => {
    const series = [rule("a", "2026-01-01", "2026-01-31", 10), rule("b", "2026-03-01", null, 14)];
    const plan = planSetFrom(series, "2026-01-15", { amountType: "fixed", value: 10 });
    expect(plan).toEqual({ updates: [{ id: "a", data: { effectiveTo: "2026-02-28" } }], create: null });
  });

  it("splits a stretch that has an end, keeping the part after the date for the new amount", () => {
    const series = [rule("a", "2026-01-01", "2026-12-31", 10)];
    const plan = planSetFrom(series, "2026-06-01", { amountType: "fixed", value: 11 });
    expect(plan.updates).toEqual([{ id: "a", data: { effectiveTo: "2026-05-31" } }]);
    expect(plan.create).toEqual({ amountType: "fixed", value: 11, effectiveFrom: "2026-06-01", effectiveTo: null });
  });
});

describe("a series stays well formed, whatever is set when", () => {
  it("recognises a malformed one", () => {
    expect(isWellFormed([rule("a", "2026-01-01", "2026-02-01", 1), rule("b", "2026-02-01", null, 2)])).toBe(false);
    expect(isWellFormed([rule("a", "2026-01-01", null, 1), rule("b", "2026-02-01", null, 2)])).toBe(false);
    expect(isWellFormed([rule("a", "2026-03-01", "2026-02-01", 1)])).toBe(false);
    expect(isWellFormed([rule("a", "2026-01-01", "2026-01-31", 1), rule("b", "2026-02-01", null, 2)])).toBe(true);
    expect(isWellFormed([])).toBe(true);
  });

  it("never overlaps, and gives the new amount to every day from the date to the next stretch, across many random changes", () => {
    const rng = makeRng(20261113);
    const first = "2026-01-01";
    const days = Array.from({ length: 200 }, (_, i) => addDays(first, i));
    const coverage = (series: StoredRule[]) => new Map(days.map((day) => [day, ruleOn(series, day)] as const));

    for (let round = 0; round < 60; round += 1) {
      let series: StoredRule[] = [];
      for (let step = 0; step < 14; step += 1) {
        const from = addDays(first, rng.int(0, 199));
        const next = { amountType: rng.chance(0.2) ? ("percentage" as const) : ("fixed" as const), value: rng.int(1, 6) * 5 };
        const before = coverage(series);
        const following = [...series].filter((r) => r.effectiveFrom > from).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];
        const reach = following ? addDays(following.effectiveFrom, -1) : null;

        series = apply(series, planSetFrom(series, from, next), `r${round}-${step}`);

        expect(isWellFormed(series), `round ${round} step ${step}`).toBe(true);
        const after = coverage(series);
        for (const day of days) {
          const was = before.get(day);
          const is = after.get(day);
          if (day < from || (reach !== null && day > reach)) {
            // Outside the span being set: exactly as before.
            expect(is?.value ?? null, `${day} outside`).toBe(was?.value ?? null);
            expect(is?.amountType ?? null, `${day} outside`).toBe(was?.amountType ?? null);
          } else {
            // Inside it: the new amount, with nothing left uncovered.
            expect(is?.value, `${day} inside`).toBe(next.value);
            expect(is?.amountType, `${day} inside`).toBe(next.amountType);
          }
        }
      }
    }
  });
});
