// The cost service against the database: who may change costs, what is refused, that periods never overlap even when two people
// edit at once, that every change is written to the audit log in words, and what Cost Master shows for the sample shop.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError } from "@/lib/access/errors";
import { describeAudit } from "@/lib/access/audit-text";
import { addDays, todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { SAMPLE_PRODUCTS } from "@/lib/samples/catalog";
import { productsCsv } from "@/lib/samples/products";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { loadCostSetup } from "./queries";
import { isWellFormed, ruleOn, type StoredRule } from "./series";
import { deleteExpense, removeCostPeriod, saveExpense, setCost, setProductCosts, type CostActor } from "./service";
import { COST_BASELINE } from "./types";

const TODAY = todayInTimezone("Asia/Kolkata");
const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

const actorOf = (tenant: Tenant, permissions: CostActor["permissions"] = ["manage.costs"]): CostActor => ({ id: tenant.userId, businessId: tenant.businessId, permissions });

const seriesOf = async (businessId: string, costType: string, scope: string, ref: string | null): Promise<(StoredRule & { note: string | null })[]> =>
  (await db.costRule.findMany({ where: { businessId, costType, scope: scope as "global" | "sku" | "channel", scopeRef: ref }, orderBy: { effectiveFrom: "asc" } })).map((rule) => ({
    id: rule.id,
    costType: rule.costType as StoredRule["costType"],
    scope: rule.scope,
    scopeRef: rule.scopeRef,
    amountType: rule.amountType,
    value: Number(rule.value),
    effectiveFrom: day(rule.effectiveFrom)!,
    effectiveTo: day(rule.effectiveTo),
    note: rule.note,
  }));

const sku = (value: string, from: string, amount: string | number) => ({ costType: "cogs", scope: "sku", scopeRef: value, amountType: "fixed", value: amount, effectiveFrom: from });

async function refusal(work: Promise<unknown>): Promise<AccessError> {
  try {
    await work;
  } catch (error) {
    expect(error).toBeInstanceOf(AccessError);
    return error as AccessError;
  }
  throw new Error("expected the change to be refused");
}

describe("changing a cost", () => {
  let tenant: Tenant;
  beforeAll(async () => {
    tenant = await createTenant("cost-service");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("starts a SKU's cost from the start, then changes it from a date without touching the days before", async () => {
    expect(await setCost(actorOf(tenant), sku("PEN-1", COST_BASELINE, "62"))).toEqual({ changed: true });
    expect(await setCost(actorOf(tenant), sku("PEN-1", "2026-11-01", "70"))).toEqual({ changed: true });
    const series = await seriesOf(tenant.businessId, "cogs", "sku", "PEN-1");
    expect(series.map((rule) => [rule.value, rule.effectiveFrom, rule.effectiveTo])).toEqual([
      [62, COST_BASELINE, "2026-10-31"],
      [70, "2026-11-01", null],
    ]);
    expect(ruleOn(series, "2026-10-31")?.value).toBe(62);
    expect(ruleOn(series, "2026-11-01")?.value).toBe(70);
    expect(ruleOn(series, "2019-05-05")?.value).toBe(62);
  });

  it("does nothing, and writes no audit entry, when the cost is already that", async () => {
    const before = await db.auditLog.count({ where: { userId: tenant.userId, action: "cost.set" } });
    expect(await setCost(actorOf(tenant), sku("PEN-1", "2026-11-05", "70"))).toEqual({ changed: false });
    expect(await db.auditLog.count({ where: { userId: tenant.userId, action: "cost.set" } })).toBe(before);
  });

  it("writes each change to the audit log, in words a person can read", async () => {
    const entries = await db.auditLog.findMany({ where: { userId: tenant.userId, action: "cost.set" }, orderBy: { createdAt: "asc" } });
    const lines = entries.map((entry) => describeAudit({ action: entry.action, before: entry.beforeJson, after: entry.afterJson }));
    expect(lines).toEqual([
      "Set the product cost of PEN-1 to ₹62 per unit from the start",
      expect.stringMatching(/^Set the product cost of PEN-1 to ₹70 per unit from /),
    ]);
  });

  it("keeps the spelling a SKU was first given, whatever case a later change uses", async () => {
    await setCost(actorOf(tenant), sku("  pen-1 ", "2026-12-01", "75"));
    const spelled = await db.costRule.findMany({ where: { businessId: tenant.businessId, scopeRef: { equals: "PEN-1", mode: "insensitive" } } });
    expect(new Set(spelled.map((rule) => rule.scopeRef))).toEqual(new Set(["PEN-1"]));
    expect(spelled).toHaveLength(3);
  });

  it("handles store-wide and channel costs, as a rupee amount or a percentage", async () => {
    await setCost(actorOf(tenant), { costType: "packaging", scope: "global", scopeRef: null, amountType: "fixed", value: "12", effectiveFrom: COST_BASELINE, note: "boxes and tape" });
    await setCost(actorOf(tenant), { costType: "payment_fee", scope: "global", scopeRef: null, amountType: "percentage", value: "2", effectiveFrom: COST_BASELINE });
    await setCost(actorOf(tenant), { costType: "packaging", scope: "channel", scopeRef: "pos", amountType: "fixed", value: "0", effectiveFrom: COST_BASELINE });
    const packaging = await seriesOf(tenant.businessId, "packaging", "global", null);
    expect(packaging).toHaveLength(1);
    expect(packaging[0]).toMatchObject({ value: 12, amountType: "fixed", note: "boxes and tape" });
    expect((await seriesOf(tenant.businessId, "payment_fee", "global", null))[0]).toMatchObject({ value: 2, amountType: "percentage" });
    expect((await seriesOf(tenant.businessId, "packaging", "channel", "pos"))[0].value).toBe(0);
  });

  it("refuses a person without the permission, whatever they send, and changes nothing", async () => {
    const before = await db.costRule.count({ where: { businessId: tenant.businessId } });
    for (const permissions of [[], ["view.profitability"]] as const) {
      const error = await refusal(setCost(actorOf(tenant, [...permissions]), sku("PEN-1", "2026-11-01", "1")));
      expect(error.status).toBe(403);
      expect((await refusal(removeCostPeriod(actorOf(tenant, [...permissions]), "x"))).status).toBe(403);
      expect((await refusal(saveExpense(actorOf(tenant, [...permissions]), null, { category: "Rent", amount: "1", date: TODAY, recurrence: "once", isFixed: true }))).status).toBe(403);
      expect((await refusal(setProductCosts(actorOf(tenant, [...permissions]), [{ sku: "A", value: "1", effectiveFrom: TODAY }]))).status).toBe(403);
    }
    expect(await db.costRule.count({ where: { businessId: tenant.businessId } })).toBe(before);
  });

  it("refuses what doesn't make sense, with a message that says what to fix", async () => {
    const bad = async (input: object, pattern: RegExp) => {
      const error = await refusal(setCost(actorOf(tenant), { ...sku("PEN-2", "2026-11-01", "5"), ...input }));
      expect(error.status).toBe(400);
      expect(error.message).toMatch(pattern);
    };
    await bad({ value: "-5" }, /number/);
    await bad({ value: "ten" }, /number/);
    await bad({ amountType: "percentage", value: "150" }, /more than 100/);
    await bad({ effectiveFrom: "2026-13-45" }, /real date/);
    await bad({ effectiveFrom: "2040-01-01" }, /year ahead/);
    await bad({ costType: "packaging" }, /can't be set for one SKU/);
    await bad({ scopeRef: "" }, /Enter the SKU/);
    expect(await db.costRule.count({ where: { businessId: tenant.businessId, scopeRef: "PEN-2" } })).toBe(0);
  });

  it("never mixes up two businesses: a rule of another business can't be removed", async () => {
    const other = await createTenant("cost-service-other");
    try {
      await setCost(actorOf(other), sku("THEIRS", COST_BASELINE, "9"));
      const theirs = await db.costRule.findFirstOrThrow({ where: { businessId: other.businessId } });
      expect((await refusal(removeCostPeriod(actorOf(tenant), theirs.id))).status).toBe(404);
      expect(await db.costRule.count({ where: { businessId: other.businessId } })).toBe(1);
      // And the same SKU name in two businesses is two separate series.
      await setCost(actorOf(tenant), sku("THEIRS", COST_BASELINE, "3"));
      expect(Number((await db.costRule.findFirstOrThrow({ where: { businessId: other.businessId } })).value)).toBe(9);
    } finally {
      await other.dispose();
    }
  });

  it("removes one period, leaving those days without a cost, and says so in the audit log", async () => {
    const series = await seriesOf(tenant.businessId, "cogs", "sku", "PEN-1");
    const middle = series.find((rule) => rule.value === 70)!;
    await removeCostPeriod(actorOf(tenant), middle.id);
    const after = await seriesOf(tenant.businessId, "cogs", "sku", "PEN-1");
    expect(after.map((rule) => rule.value)).toEqual([62, 75]);
    expect(ruleOn(after, "2026-11-15")).toBeNull();
    const entry = await db.auditLog.findFirstOrThrow({ where: { userId: tenant.userId, action: "cost.removed" } });
    expect(describeAudit({ action: entry.action, before: entry.beforeJson, after: entry.afterJson })).toMatch(/^Removed a period of the product cost of PEN-1 \(₹70 per unit from /);
    expect((await refusal(removeCostPeriod(actorOf(tenant), middle.id))).status).toBe(404);
  });
});

describe("saving product costs in bulk", () => {
  let tenant: Tenant;
  beforeAll(async () => {
    tenant = await createTenant("cost-bulk");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("saves them all in one go and counts the ones that were already that cost", async () => {
    const first = await setProductCosts(actorOf(tenant), [
      { sku: "A-1", value: "10", effectiveFrom: COST_BASELINE },
      { sku: "A-2", value: "20.50", effectiveFrom: COST_BASELINE },
    ]);
    expect(first).toEqual({ changed: 2, unchanged: 0 });
    const second = await setProductCosts(actorOf(tenant), [
      { sku: "A-1", value: "10", effectiveFrom: TODAY },
      { sku: "A-2", value: "22", effectiveFrom: TODAY },
      { sku: "A-3", value: "5", effectiveFrom: COST_BASELINE },
    ]);
    expect(second).toEqual({ changed: 2, unchanged: 1 });
    expect((await seriesOf(tenant.businessId, "cogs", "sku", "A-2")).map((rule) => [rule.value, rule.effectiveFrom, rule.effectiveTo])).toEqual([
      [20.5, COST_BASELINE, addDays(TODAY, -1)],
      [22, TODAY, null],
    ]);
  });

  it("writes one audit entry for the whole batch, listing what changed", async () => {
    const entries = await db.auditLog.findMany({ where: { userId: tenant.userId, action: "cost.products_set" }, orderBy: { createdAt: "asc" } });
    expect(entries).toHaveLength(2);
    expect(describeAudit({ action: "cost.products_set", before: null, after: entries[1].afterJson })).toBe("Changed the product cost of 2 SKUs");
    const changes = (entries[1].afterJson as { changes: { sku: string; before: string | null; after: string }[] }).changes;
    expect(changes.find((change) => change.sku === "A-2")).toMatchObject({ before: "₹20.5 per unit", after: "₹22 per unit" });
  });

  it("saves nothing at all if one row is wrong, and names the row", async () => {
    const before = await db.costRule.count({ where: { businessId: tenant.businessId } });
    const error = await refusal(
      setProductCosts(actorOf(tenant), [
        { sku: "B-1", value: "1", effectiveFrom: COST_BASELINE },
        { sku: "B-2", value: "abc", effectiveFrom: COST_BASELINE },
      ]),
    );
    expect(error.message).toMatch(/^B-2: .*number/);
    expect(await db.costRule.count({ where: { businessId: tenant.businessId } })).toBe(before);
  });

  it("refuses the same SKU twice, an empty batch and one that is too big", async () => {
    expect((await refusal(setProductCosts(actorOf(tenant), [{ sku: "C-1", value: "1", effectiveFrom: TODAY }, { sku: "c-1", value: "2", effectiveFrom: TODAY }]))).message).toMatch(/appears twice/);
    expect((await refusal(setProductCosts(actorOf(tenant), []))).message).toMatch(/nothing to save/);
    const many = Array.from({ length: 501 }, (_, i) => ({ sku: `S-${i}`, value: "1", effectiveFrom: TODAY }));
    expect((await refusal(setProductCosts(actorOf(tenant), many))).message).toMatch(/at most 500/);
  });
});

describe("two people changing the same cost at once", () => {
  it("leave one well-formed history, whatever order they land in", async () => {
    const tenant = await createTenant("cost-race");
    try {
      await setCost(actorOf(tenant), sku("RACE-1", COST_BASELINE, "10"));
      const dates = ["2026-02-01", "2026-04-01", "2026-03-01", "2026-06-01", "2026-05-01", "2026-01-15", "2026-07-01", "2026-08-01"];
      await Promise.all(dates.map((date, i) => setCost(actorOf(tenant), sku("RACE-1", date, 20 + i))));
      const series = await seriesOf(tenant.businessId, "cogs", "sku", "RACE-1");
      expect(isWellFormed(series)).toBe(true);
      // Each date's change started a period on that day, and nothing was lost or doubled.
      for (const [i, date] of dates.entries()) expect(series.some((rule) => rule.effectiveFrom === date && rule.value === 20 + i), date).toBe(true);
      expect(series.filter((rule) => rule.effectiveTo === null)).toHaveLength(1);
    } finally {
      await tenant.dispose();
    }
  });
});

describe("expenses", () => {
  let tenant: Tenant;
  beforeAll(async () => {
    tenant = await createTenant("expenses");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("adds a monthly fixed expense and a one-off one, and changes and deletes them", async () => {
    const rent = await saveExpense(actorOf(tenant), null, { category: "  Office   rent ", amount: "45,000", date: "2026-10-01", recurrence: "monthly", isFixed: true, note: "Andheri" });
    await saveExpense(actorOf(tenant), null, { category: "Photoshoot", amount: "30000", date: "2026-10-12", recurrence: "once", endDate: "2026-12-01", isFixed: false });
    let rows = await db.expense.findMany({ where: { businessId: tenant.businessId }, orderBy: { date: "asc" } });
    expect(rows.map((row) => [row.category, Number(row.amount), day(row.date), row.recurrence, row.isFixed, day(row.endDate), row.note])).toEqual([
      ["Office rent", 45000, "2026-10-01", "monthly", true, null, "Andheri"],
      ["Photoshoot", 30000, "2026-10-12", "once", false, null, null],
    ]);

    await saveExpense(actorOf(tenant), rent.id, { category: "Office rent", amount: "48000", date: "2026-10-01", recurrence: "monthly", endDate: "2027-03-31", isFixed: true });
    rows = await db.expense.findMany({ where: { businessId: tenant.businessId }, orderBy: { date: "asc" } });
    expect([Number(rows[0].amount), day(rows[0].endDate)]).toEqual([48000, "2027-03-31"]);

    await deleteExpense(actorOf(tenant), rows[1].id);
    expect(await db.expense.count({ where: { businessId: tenant.businessId } })).toBe(1);

    const lines = (await db.auditLog.findMany({ where: { userId: tenant.userId, action: { startsWith: "expense." } }, orderBy: { createdAt: "asc" } })).map((entry) =>
      describeAudit({ action: entry.action, before: entry.beforeJson, after: entry.afterJson }),
    );
    expect(lines).toEqual([
      "Added the expense Office rent, ₹45,000 a month",
      "Added the expense Photoshoot, ₹30,000",
      "Changed the expense Office rent, ₹45,000 a month to Office rent, ₹48,000 a month",
      "Deleted the expense Photoshoot, ₹30,000",
    ]);
  });

  it("refuses wrong input, other people's expenses and people without the permission", async () => {
    expect((await refusal(saveExpense(actorOf(tenant), null, { category: "", amount: "1", date: TODAY, recurrence: "once", isFixed: true }))).message).toMatch(/what the expense is for/);
    expect((await refusal(saveExpense(actorOf(tenant), null, { category: "X", amount: "0", date: TODAY, recurrence: "once", isFixed: true }))).message).toMatch(/more than zero/);
    expect((await refusal(saveExpense(actorOf(tenant), "nope", { category: "X", amount: "5", date: TODAY, recurrence: "once", isFixed: true }))).status).toBe(404);
    expect((await refusal(deleteExpense(actorOf(tenant), "nope"))).status).toBe(404);

    const other = await createTenant("expenses-other");
    try {
      const theirs = await saveExpense(actorOf(other), null, { category: "Theirs", amount: "5", date: TODAY, recurrence: "once", isFixed: true });
      expect((await refusal(deleteExpense(actorOf(tenant), theirs.id))).status).toBe(404);
      expect((await refusal(saveExpense(actorOf(tenant), theirs.id, { category: "Mine now", amount: "5", date: TODAY, recurrence: "once", isFixed: true }))).status).toBe(404);
      expect(await db.expense.findUniqueOrThrow({ where: { id: theirs.id } })).toMatchObject({ category: "Theirs" });
    } finally {
      await other.dispose();
    }
    expect((await refusal(deleteExpense(actorOf(tenant, ["view.profitability"]), "x"))).status).toBe(403);
  });
});

describe("what Cost Master shows for the sample shop", () => {
  const { orders } = generateOrders();
  let tenant: Tenant;

  // Worked out straight from the generated orders, not from the SQL.
  const sold = new Map<string, { units: number; revenue: number; lastDay: string }>();
  for (const order of orders.filter((o) => !o.cancelledAt)) {
    for (const line of order.lines) {
      const entry = sold.get(line.product.sku) ?? { units: 0, revenue: 0, lastDay: "" };
      entry.units += line.quantity;
      entry.revenue += line.unitPrice * line.quantity - line.discount;
      entry.lastDay = entry.lastDay > istDay(order.createdAt) ? entry.lastDay : istDay(order.createdAt);
      sold.set(line.product.sku, entry);
    }
  }

  beforeAll(async () => {
    tenant = await createTenant("cost-setup");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("lists every SKU that sold, biggest first, with its units and sales, all without a cost", async () => {
    const setup = await loadCostSetup(tenant.businessId);
    expect(setup.hasOrders).toBe(true);
    expect(setup.skus.map((row) => row.sku).sort()).toEqual([...sold.keys()].sort());
    for (const row of setup.skus) {
      const truth = sold.get(row.sku)!;
      expect(row.units, row.sku).toBe(truth.units);
      expect(row.revenue, row.sku).toBeCloseTo(truth.revenue, 2);
      expect(row.lastSold, row.sku).toBe(truth.lastDay);
      expect(row.cost).toBeNull();
    }
    expect(setup.skus.map((row) => row.revenue)).toEqual([...setup.skus.map((row) => row.revenue)].sort((a, b) => b - a));
    expect(setup.coverage).toMatchObject({ skusSold: sold.size, skusCosted: 0, costedRevenue: 0, unskuedLines: 0 });
    expect(setup.channels.length).toBeGreaterThan(0);
  });

  it("shows costs, and how much of what sold they cover, once a products file is imported for some SKUs", async () => {
    const some = new Set(SAMPLE_PRODUCTS.slice(0, 8).map((product) => product.sku));
    await importFile(tenant, { source: "shopify", reportType: "products", fileName: "SAMPLE-shopify-products-some.csv", content: productsCsv(SAMPLE_PRODUCTS, (product) => (some.has(product.sku) ? product.cost : null)) });
    const setup = await loadCostSetup(tenant.businessId);
    const costed = setup.skus.filter((row) => row.cost !== null);
    expect(costed.map((row) => row.sku).sort()).toEqual([...some].filter((s) => sold.has(s)).sort());
    for (const row of costed) {
      expect(row.cost).toMatchObject({ value: SAMPLE_PRODUCTS.find((product) => product.sku === row.sku)!.cost, since: COST_BASELINE, imported: true });
      expect(row.history).toHaveLength(1);
    }
    const truthRevenue = [...sold.values()].reduce((sum, entry) => sum + entry.revenue, 0);
    const truthCosted = [...sold].filter(([key]) => some.has(key)).reduce((sum, [, entry]) => sum + entry.revenue, 0);
    expect(setup.coverage.revenue).toBeCloseTo(truthRevenue, 2);
    expect(setup.coverage.costedRevenue).toBeCloseTo(truthCosted, 2);
    expect(setup.coverage.skusCosted).toBe(costed.length);
    // SKUs without a cost come first, so what still needs doing is at the top.
    const firstWithCost = setup.skus.findIndex((row) => row.cost !== null);
    expect(setup.skus.slice(0, firstWithCost).every((row) => row.cost === null)).toBe(true);
  });

  it("shows a change that starts later, and a cost that has ended, apart from the cost in force today", async () => {
    const [a, b] = SAMPLE_PRODUCTS.slice(0, 2);
    await setCost(actorOf(tenant), sku(a.sku, addDays(TODAY, 10), "999"));
    const rows = await db.costRule.findMany({ where: { businessId: tenant.businessId, scopeRef: b.sku } });
    await db.costRule.update({ where: { id: rows[0].id }, data: { effectiveTo: new Date(`${addDays(TODAY, -5)}T00:00:00Z`) } });
    const setup = await loadCostSetup(tenant.businessId);
    const first = setup.skus.find((row) => row.sku === a.sku)!;
    expect(first.cost?.value).toBe(a.cost);
    expect(first.upcoming).toEqual({ value: 999, from: addDays(TODAY, 10) });
    const second = setup.skus.find((row) => row.sku === b.sku)!;
    expect(second.cost).toBeNull();
    expect(second.ended).toEqual({ value: b.cost, until: addDays(TODAY, -5) });
  });

  it("groups the other costs into series with the one in force today, and lists the expenses", async () => {
    await setCost(actorOf(tenant), { costType: "packaging", scope: "global", scopeRef: null, amountType: "fixed", value: "12", effectiveFrom: COST_BASELINE });
    await setCost(actorOf(tenant), { costType: "packaging", scope: "global", scopeRef: null, amountType: "fixed", value: "14", effectiveFrom: addDays(TODAY, 30) });
    await saveExpense(actorOf(tenant), null, { category: "Rent", amount: "45000", date: "2026-10-01", recurrence: "monthly", isFixed: true });
    const setup = await loadCostSetup(tenant.businessId);
    const packaging = setup.series.find((entry) => entry.costType === "packaging" && entry.scope === "global")!;
    expect(packaging.current).toMatchObject({ value: 12, effectiveFrom: COST_BASELINE });
    expect(packaging.periods.map((rule) => rule.value)).toEqual([14, 12]);
    expect(setup.series.every((entry) => !(entry.costType === "cogs" && entry.scope === "sku"))).toBe(true);
    expect(setup.expenses.map((expense) => [expense.category, expense.amount, expense.recurrence, expense.isFixed])).toEqual([["Rent", 45000, "monthly", true]]);
  });
});
