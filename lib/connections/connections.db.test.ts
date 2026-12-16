// Connections against the real database: saving a key (checked first, sealed, never shown again), who may and which brand, and a read going
// through the real import pipeline (Shopify orders, product costs and stock, Meta campaigns) with the same checks, history and undo as a file.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessError } from "@/lib/access/errors";
import { listActivity } from "@/lib/access/activity";
import { db } from "@/lib/db";
import { runImport, runValidation } from "@/lib/imports/jobs";
import { createTenant, rollback, type Tenant } from "@/tests/db/harness";
import type { ConnectionSource } from "./catalog";
import { campaignsCsv, type InsightRow } from "./meta";
import { dueConnections, recoverStuckSyncs, releaseLongRunning, runConnection, syncTick, type RunDeps } from "./runner";
import { listConnections, removeConnection, requestSync, requestSyncAll, saveConnection, setSchedule, testConnection, type ConnectionActor } from "./service";
import { costsCsv, ordersCsv, stockCsv } from "./shopify";
import { ConnectorError, type CollectContext, type Connector, type SyncJob } from "./types";

process.env.AUTH_SECRET ||= "a-test-auth-secret-that-is-long-enough";

const SHOP = "crayolaindia.myshopify.com";
const TOKEN = "shpat_0123456789abcdef";
const META_TOKEN = "EAAB0123456789abcdefXYZ";
const BASE = new Date("2026-11-14T10:00:00.000Z");

const money = (amount: string) => ({ shopMoney: { amount } });
type Order = Parameters<typeof ordersCsv>[0][number];
type Variant = Parameters<typeof costsCsv>[0][number];

const order = (n: number, over: Partial<Order> = {}): Order => ({
  id: `gid://shopify/Order/${9000 + n}`,
  name: `#${9000 + n}`,
  createdAt: "2026-11-13T05:38:10Z",
  updatedAt: "2026-11-13T06:00:00Z",
  cancelledAt: null,
  displayFinancialStatus: "PAID",
  displayFulfillmentStatus: "UNFULFILLED",
  currencyCode: "INR",
  email: `buyer${n}@example.com`,
  phone: null,
  sourceName: "web",
  paymentGatewayNames: ["Cash on Delivery (COD)"],
  discountCodes: [],
  subtotalPriceSet: money("1000.00"),
  totalShippingPriceSet: money("50.00"),
  totalTaxSet: money("0.00"),
  totalPriceSet: money("1050.00"),
  totalDiscountsSet: money("0.00"),
  totalRefundedSet: money("0.00"),
  shippingAddress: { name: "Asha Rao", city: "Pune", province: "Maharashtra", zip: "411001", phone: "+919800000000" },
  billingAddress: { name: "Asha Rao" },
  transactions: [],
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [{ name: "Gel pen", sku: "PEN-1", quantity: 2, originalUnitPriceSet: money("500.00"), totalDiscountSet: money("0.00") }] },
  ...over,
});

const variant = (sku: string, cost: string, on: number): Variant => ({
  sku,
  displayName: `Item ${sku}`,
  product: { handle: `item-${sku.toLowerCase()}`, title: `Item ${sku}` },
  inventoryItem: { tracked: true, unitCost: { amount: cost }, inventoryLevels: { nodes: [{ location: { name: "Pune warehouse" }, quantities: [{ name: "available", quantity: on }, { name: "on_hand", quantity: on }] }] } },
});

const insight = (day: string, spend: string): InsightRow => ({
  date_start: day,
  campaign_id: "120001",
  campaign_name: "Festive retarget",
  account_currency: "INR",
  spend,
  impressions: "20000",
  reach: "15000",
  inline_link_clicks: "420",
  actions: [{ action_type: "omni_purchase", value: "9" }],
  action_values: [{ action_type: "omni_purchase", value: "18400.00" }],
});

/** What the pretend platform says on the next read. */
type Script = { jobs: SyncJob[] | (() => SyncJob[]); verify: { ok: true; detail: string } | { ok: false; error: string }; seen: CollectContext[]; fail?: Error };
const script = (): Script => ({ jobs: [], verify: { ok: true, detail: "Connected to the pretend platform." }, seen: [] });

const connectorFor = (source: ConnectionSource, state: Script): Connector => ({
  source,
  verify: async () => state.verify,
  collect: async (context) => {
    state.seen.push(context);
    if (state.fail) throw state.fail;
    return typeof state.jobs === "function" ? state.jobs() : state.jobs;
  },
});

const ordersJob = (orders: Order[], over: Partial<SyncJob> = {}): SyncJob => {
  const { csv, rows } = ordersCsv(orders);
  return { report: "orders", source: "shopify", reportType: "orders", label: "orders", csv, rows: orders.length || rows, cursor: "2026-11-13T06:00:00.000Z", ...over };
};
const stockJob = (variants: Variant[]): SyncJob => ({ report: "inventory", source: "shopify", reportType: "inventory", label: "inventory", ...stockCsv(variants), cursor: BASE.toISOString() });
const costsJob = (variants: Variant[]): SyncJob => ({ report: "products", source: "shopify", reportType: "products", label: "product costs", ...costsCsv(variants), cursor: BASE.toISOString() });
const campaignJob = (rows: InsightRow[], cursor = "2026-11-14"): SyncJob => ({ report: "campaigns", source: "meta_ads", reportType: "campaign_performance", label: "campaigns by day", ...campaignsCsv(rows), cursor });

describe("connections, against the database", () => {
  let a: Tenant;
  let b: Tenant;
  let ownerA: ConnectionActor;
  let ownerB: ConnectionActor;
  const shopify = script();
  const meta = script();
  let clock = BASE;
  const deps: RunDeps = {
    connectors: { shopify: connectorFor("shopify", shopify), meta_ads: connectorFor("meta_ads", meta) },
    now: () => clock,
    allowLocal: false,
    // The worker does this in the app; here the test does it directly, as the import tests do.
    advance: async (importId, stage) => (stage === "validate" ? runValidation(importId) : runImport(importId)),
  };
  const serviceDeps = { connectors: deps.connectors, allowLocal: false, now: () => clock };

  const row = async (businessId: string, source: string) => db.connection.findFirstOrThrow({ where: { businessId, source } });
  const runs = (connectionId: string) => db.syncRun.findMany({ where: { connectionId }, orderBy: { startedAt: "asc" } });

  beforeAll(async () => {
    a = await createTenant("connections-a");
    b = await createTenant("connections-b");
    ownerA = { id: a.userId, businessId: a.businessId, permissions: ["admin.users"] } as ConnectionActor;
    ownerB = { id: b.userId, businessId: b.businessId, permissions: ["admin.users"] } as ConnectionActor;
  });
  afterAll(async () => {
    await a?.dispose();
    await b?.dispose();
  });

  describe("saving a key", () => {
    it("needs the permission to manage accounts", async () => {
      const analyst = { ...ownerA, permissions: ["view.dashboard"] } as unknown as ConnectionActor;
      for (const act of [
        () => saveConnection(analyst, { source: "shopify", account: SHOP, keys: { accessToken: TOKEN } }, serviceDeps),
        () => testConnection(analyst, "x", serviceDeps),
        () => setSchedule(analyst, "x", { autoSync: true, intervalMinutes: 60 }),
        () => requestSync(analyst, "x"),
        () => requestSyncAll(analyst),
        () => removeConnection(analyst, "x"),
      ]) {
        await expect(act()).rejects.toMatchObject({ status: 403 });
      }
      expect(await db.connection.count({ where: { businessId: a.businessId } })).toBe(0);
    });

    it("keeps nothing when the platform says the key is bad", async () => {
      shopify.verify = { ok: false, error: "Shopify refused the key (401). Replace it on this screen." };
      await expect(saveConnection(ownerA, { source: "shopify", account: SHOP, keys: { accessToken: TOKEN } }, serviceDeps)).rejects.toThrow(/refused the key/);
      expect(await db.connection.count({ where: { businessId: a.businessId } })).toBe(0);
      shopify.verify = { ok: true, detail: "Connected to Crayola India (INR, Asia/Kolkata)." };
    });

    it("refuses a wrong address, a missing key and a bad schedule before asking the platform", async () => {
      await expect(saveConnection(ownerA, { source: "shopify", account: "example.com", keys: { accessToken: TOKEN } }, serviceDeps)).rejects.toThrow(/own address/);
      await expect(saveConnection(ownerA, { source: "shopify", account: SHOP, keys: {} }, serviceDeps)).rejects.toThrow(/Client ID/);
      await expect(saveConnection(ownerA, { source: "shopify", account: SHOP, keys: { accessToken: TOKEN }, intervalMinutes: 7 }, serviceDeps)).rejects.toThrow(/how often/i);
      await expect(saveConnection(ownerA, { source: "tiktok", account: SHOP, keys: { accessToken: TOKEN } }, serviceDeps)).rejects.toBeInstanceOf(AccessError);
      expect(shopify.seen).toHaveLength(0);
    });

    it("stores the key sealed, shows only its last four characters, and asks for a read at once", async () => {
      const saved = await saveConnection(ownerA, { source: "shopify", account: ` https://${SHOP}/admin `, keys: { accessToken: TOKEN } }, serviceDeps);
      expect(saved.detail).toMatch(/Connected to Crayola India/);
      const stored = await row(a.businessId, "shopify");
      expect(stored.accountRef).toBe(SHOP);
      expect(stored.sealedKeys).not.toContain(TOKEN);
      expect(stored).toMatchObject({ keyHint: "…cdef", autoSync: true, intervalMinutes: 30, status: "never", failures: 0, createdById: a.userId });
      expect(stored.syncRequestedAt).not.toBeNull();

      const shown = await listConnections(a.businessId, BASE);
      expect(shown).toHaveLength(1);
      expect(shown[0]).toMatchObject({ source: "shopify", accountRef: SHOP, keyHint: "…cdef", syncs: true, running: false, syncRequested: true });
      expect(JSON.stringify(shown)).not.toContain(TOKEN);
      expect(JSON.stringify(shown)).not.toContain("sealed");
    });

    it("writes what was done to the activity log, never the key", async () => {
      const entries = await db.auditLog.findMany({ where: { businessId: a.businessId, action: { startsWith: "connection." } } });
      expect(entries.map((entry) => entry.action)).toEqual(["connection.saved"]);
      expect(JSON.stringify(entries)).not.toContain(TOKEN);
      const feed = await listActivity(a.businessId, { kind: "settings", userId: null, range: null, q: "", page: 1 }, "Asia/Kolkata");
      expect(feed.rows.map((entry) => entry.text)).toContain(`Saved the Shopify key for ${SHOP} (ends …cdef)`);
    });

    it("replaces the key when the same account is saved again, and keeps one connection", async () => {
      const before = await row(a.businessId, "shopify");
      await saveConnection(ownerA, { source: "shopify", account: SHOP, keys: { accessToken: "shpat_fedcba9876543210" }, intervalMinutes: 60, autoSync: false }, serviceDeps);
      const after = await row(a.businessId, "shopify");
      expect(after.id).toBe(before.id);
      expect(after).toMatchObject({ keyHint: "…3210", autoSync: false, intervalMinutes: 60 });
      expect(await db.connection.count({ where: { businessId: a.businessId } })).toBe(1);
      const feed = await db.auditLog.findMany({ where: { businessId: a.businessId, action: "connection.saved" }, orderBy: { createdAt: "asc" } });
      expect(feed.map((entry) => (entry.afterJson as { replaced: boolean }).replaced)).toEqual([false, true]);
      // Put it back for the reads below.
      await saveConnection(ownerA, { source: "shopify", account: SHOP, keys: { accessToken: TOKEN }, intervalMinutes: 30 }, serviceDeps);
    });

    it("saves the keys of a platform that isn't read yet, without asking it anything and without ever making it due", async () => {
      const saved = await saveConnection(ownerA, { source: "prozo", account: "gtKFFx", keys: { apiKey: "a-long-merchant-salt" } }, serviceDeps);
      expect(saved.detail).toMatch(/isn't read automatically yet/);
      const payu = await row(a.businessId, "prozo");
      expect(payu).toMatchObject({ syncRequestedAt: null, nextRunAt: null });
      const shown = (await listConnections(a.businessId, BASE)).find((entry) => entry.source === "prozo");
      expect(shown).toMatchObject({ syncs: false, nextRun: "not read automatically yet" });
      await expect(requestSync(ownerA, payu.id)).rejects.toThrow(/isn't read automatically yet/);
      expect((await testConnection(ownerA, payu.id, serviceDeps)).message).toMatch(/nothing to try it on/);
      expect((await dueConnections(new Date("2030-01-01"))).map((entry) => entry.id)).not.toContain(payu.id);
    });
  });

  describe("brands", () => {
    it("never shows or touches another brand's connection", async () => {
      const mineA = await row(a.businessId, "shopify");
      expect(await listConnections(b.businessId)).toEqual([]);
      for (const act of [() => testConnection(ownerB, mineA.id, serviceDeps), () => setSchedule(ownerB, mineA.id, { autoSync: false, intervalMinutes: 60 }), () => requestSync(ownerB, mineA.id), () => removeConnection(ownerB, mineA.id)]) {
        await expect(act()).rejects.toMatchObject({ status: 404 });
      }
      expect(await db.connection.findUnique({ where: { id: mineA.id } })).not.toBeNull();
    });

    it("lets two brands each hold the same store, with their own key", async () => {
      await saveConnection(ownerB, { source: "shopify", account: SHOP, keys: { accessToken: "shpat_bbbbbbbbbbbbbbbb" } }, serviceDeps);
      expect((await listConnections(b.businessId)).map((entry) => entry.keyHint)).toEqual(["…bbbb"]);
      expect((await listConnections(a.businessId)).filter((entry) => entry.source === "shopify").map((entry) => entry.keyHint)).toEqual(["…cdef"]);
      await removeConnection(ownerB, (await row(b.businessId, "shopify")).id);
    });
  });

  describe("a read through the import pipeline", () => {
    it("loads Meta campaigns exactly as the file would, tied to an import that can be undone", async () => {
      await saveConnection(ownerA, { source: "meta_ads", account: "act_1234567890", keys: { accessToken: META_TOKEN } }, serviceDeps);
      const conn = await row(a.businessId, "meta_ads");
      meta.jobs = [campaignJob([insight("2026-11-12", "1000.00"), insight("2026-11-13", "1500.00")])];

      expect(await runConnection(conn.id, "manual", deps)).toBe("ok");

      expect(meta.seen[0]).toMatchObject({ keys: { accessToken: META_TOKEN }, account: "1234567890", cursor: {}, allowLocal: false });
      const after = await db.connection.findUniqueOrThrow({ where: { id: conn.id } });
      expect(after).toMatchObject({ status: "ok", failures: 0, lastError: null, runningSince: null, syncRequestedAt: null });
      expect(after.cursor).toEqual({ campaigns: "2026-11-14" });
      expect(after.nextRunAt?.toISOString()).toBe(new Date(BASE.getTime() + 60 * 60_000).toISOString());

      const imported = await db.import.findMany({ where: { businessId: a.businessId, dataSource: { type: "meta_ads" } } });
      expect(imported).toHaveLength(1);
      expect(imported[0]).toMatchObject({ status: "complete", uploadedById: a.userId, reportType: "campaign_performance" });
      expect(imported[0].fileName).toMatch(/^API sync - Meta Ads campaigns by day - 2026-11-14 10:00\.csv$/);
      const metrics = await db.adMetric.findMany({ where: { campaign: { channel: { businessId: a.businessId } } }, orderBy: { date: "asc" } });
      expect(metrics.map((metric) => Number(metric.spend))).toEqual([1000, 1500]);

      const history = await runs(conn.id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ status: "ok", report: "campaigns", trigger: "manual", importId: imported[0].id, rowsFetched: 2 });
      expect(history[0].message).toMatch(/new records?/);

      // The read can be undone from Import History like any other import.
      await rollback(a, imported[0].id);
      expect(await db.adMetric.count({ where: { campaign: { channel: { businessId: a.businessId } } } })).toBe(0);
    });

    it("reads the same days again in place: a restated day replaces itself and nothing is counted twice", async () => {
      const conn = await row(a.businessId, "meta_ads");
      clock = new Date(BASE.getTime() + 3_600_000);
      meta.jobs = [campaignJob([insight("2026-11-12", "1000.00"), insight("2026-11-13", "1500.00")])];
      await runConnection(conn.id, "schedule", deps);
      meta.jobs = [campaignJob([insight("2026-11-13", "1625.50"), insight("2026-11-14", "300.00")], "2026-11-14")];
      clock = new Date(BASE.getTime() + 2 * 3_600_000);
      expect(await runConnection(conn.id, "schedule", deps)).toBe("ok");
      const metrics = await db.adMetric.findMany({ where: { campaign: { channel: { businessId: a.businessId } } }, orderBy: { date: "asc" } });
      expect(metrics.map((metric) => [metric.date.toISOString().slice(0, 10), Number(metric.spend)])).toEqual([
        ["2026-11-12", 1000],
        ["2026-11-13", 1625.5],
        ["2026-11-14", 300],
      ]);
      expect((await runs(conn.id)).map((entry) => entry.trigger)).toEqual(["manual", "schedule", "schedule"]);
    });

    it("loads Shopify orders, stock and product costs through their own importers", async () => {
      const conn = await row(a.businessId, "shopify");
      const variants = [variant("PEN-1", "62.50", 40), variant("INK-1", "18.00", 7)];
      clock = BASE;
      shopify.jobs = [ordersJob([order(1), order(2, { displayFinancialStatus: "REFUNDED", totalRefundedSet: money("1050.00") })]), stockJob(variants), costsJob(variants)];

      expect(await runConnection(conn.id, "schedule", deps)).toBe("ok");

      const orders = await db.order.findMany({ where: { businessId: a.businessId }, orderBy: { orderNumber: "asc" } });
      expect(orders.map((entry) => [entry.orderNumber, entry.financialStatus, Number(entry.total), Number(entry.refundedTotal), entry.paymentType, entry.shippingCity])).toEqual([
        ["#9001", "paid", 1050, 0, "cod", "Pune"],
        ["#9002", "refunded", 1050, 1050, "cod", "Pune"],
      ]);
      expect(orders[0].orderDate.toISOString()).toBe("2026-11-13T05:38:10.000Z");
      expect(await db.orderItem.count({ where: { order: { businessId: a.businessId } } })).toBe(2);

      const stock = await db.stockLevel.findMany({ where: { businessId: a.businessId }, orderBy: { sku: "asc" } });
      expect(stock.map((level) => [level.sku, level.location, level.onHand])).toEqual([
        ["INK-1", "Pune warehouse", 7],
        ["PEN-1", "Pune warehouse", 40],
      ]);
      const costs = await db.costRule.findMany({ where: { businessId: a.businessId, costType: "cogs", scope: "sku" }, orderBy: { scopeRef: "asc" } });
      expect(costs.map((rule) => [rule.scopeRef, Number(rule.value)])).toEqual([
        ["INK-1", 18],
        ["PEN-1", 62.5],
      ]);

      const after = await db.connection.findUniqueOrThrow({ where: { id: conn.id } });
      expect(after.cursor).toEqual({ orders: "2026-11-13T06:00:00.000Z", inventory: BASE.toISOString(), products: BASE.toISOString() });
      expect((await runs(conn.id)).map((entry) => [entry.report, entry.status])).toEqual([
        ["orders", "ok"],
        ["inventory", "ok"],
        ["products", "ok"],
      ]);
    });

    it("tells the next read where the brand's newest order is, so a first read starts near it", async () => {
      const conn = await row(a.businessId, "shopify");
      shopify.seen.length = 0;
      shopify.jobs = [];
      await runConnection(conn.id, "schedule", deps);
      expect(shopify.seen[0].latestOrderAt?.toISOString()).toBe("2026-11-13T05:38:10.000Z");
      expect(shopify.seen[0].cursor.orders).toBe("2026-11-13T06:00:00.000Z");
    });

    it("imports nothing, and creates no import, when there is nothing new", async () => {
      const conn = await row(a.businessId, "shopify");
      const before = await db.import.count({ where: { businessId: a.businessId } });
      shopify.jobs = [ordersJob([], { rows: 0, cursor: "2026-11-13T06:00:00.000Z" })];
      expect(await runConnection(conn.id, "schedule", deps)).toBe("ok");
      expect(await db.import.count({ where: { businessId: a.businessId } })).toBe(before);
      const last = (await runs(conn.id)).at(-1);
      expect(last).toMatchObject({ report: "orders", status: "nothing_new", importId: null });
    });
  });

  describe("when a read goes wrong", () => {
    it("records the failure, backs off, keeps the cursor, and never writes the key into the problem", async () => {
      const conn = await row(a.businessId, "shopify");
      const cursorBefore = (await db.connection.findUniqueOrThrow({ where: { id: conn.id } })).cursor;
      shopify.fail = new ConnectorError(`Shopify refused the key ${TOKEN} (401).`, true);
      clock = new Date(BASE.getTime() + 10 * 3_600_000);

      expect(await runConnection(conn.id, "schedule", deps)).toBe("failing");
      let after = await db.connection.findUniqueOrThrow({ where: { id: conn.id } });
      expect(after).toMatchObject({ status: "failing", failures: 1, runningSince: null });
      expect(after.lastError).toMatch(/^Needs attention: Shopify refused the key \[key\]/);
      expect(after.lastError).not.toContain(TOKEN);
      expect(after.cursor).toEqual(cursorBefore);
      expect(after.nextRunAt?.getTime()).toBe(clock.getTime() + 30 * 60_000);

      expect(await runConnection(conn.id, "schedule", deps)).toBe("failing");
      after = await db.connection.findUniqueOrThrow({ where: { id: conn.id } });
      expect(after.failures).toBe(2);
      expect(after.nextRunAt?.getTime()).toBe(clock.getTime() + 60 * 60_000);

      const failed = (await runs(conn.id)).filter((entry) => entry.status === "failed");
      expect(failed).toHaveLength(2);
      expect(JSON.stringify(failed)).not.toContain(TOKEN);

      delete shopify.fail;
      shopify.jobs = [];
      expect(await runConnection(conn.id, "schedule", deps)).toBe("ok");
      after = await db.connection.findUniqueOrThrow({ where: { id: conn.id } });
      expect(after).toMatchObject({ status: "ok", failures: 0, lastError: null });
      expect(after.lastSuccessAt?.getTime()).toBe(clock.getTime());
    });

    it("moves on past a report the importer rejects, cancels that import, and re-reads it next time", async () => {
      const conn = await row(a.businessId, "shopify");
      const cursorBefore = (await db.connection.findUniqueOrThrow({ where: { id: conn.id } })).cursor as Record<string, string>;
      const variants = [variant("NIB-1", "5.00", 3)];
      shopify.jobs = [{ report: "orders", source: "shopify", reportType: "orders", label: "orders", csv: "Foo,Bar\r\n1,2\r\n", rows: 1, cursor: "2030-01-01T00:00:00.000Z" }, stockJob(variants)];
      clock = new Date(BASE.getTime() + 20 * 3_600_000);

      expect(await runConnection(conn.id, "schedule", deps)).toBe("failing");

      const after = await db.connection.findUniqueOrThrow({ where: { id: conn.id } });
      expect(after.cursor).toEqual({ ...cursorBefore, inventory: BASE.toISOString() });
      expect(after.lastError).toBeTruthy();
      const latest = (await runs(conn.id)).slice(-2);
      expect(latest.map((entry) => [entry.report, entry.status])).toEqual([
        ["orders", "failed"],
        ["inventory", "ok"],
      ]);
      const cancelled = await db.import.findMany({ where: { businessId: a.businessId, status: "cancelled" } });
      expect(cancelled.length).toBeGreaterThanOrEqual(1);
      expect(await db.stockLevel.count({ where: { businessId: a.businessId, sku: "NIB-1" } })).toBe(1);
    });

    it("says automatic reading isn't built for a platform it can't read, instead of crashing", async () => {
      const payu = await row(a.businessId, "prozo");
      expect(await runConnection(payu.id, "manual", deps)).toBe("failing");
      expect((await db.connection.findUniqueOrThrow({ where: { id: payu.id } })).lastError).toMatch(/isn't built for this platform yet/);
    });
  });

  describe("the timer", () => {
    it("never starts a read that is already running", async () => {
      const conn = await row(a.businessId, "meta_ads");
      await db.connection.update({ where: { id: conn.id }, data: { runningSince: new Date() } });
      expect(await runConnection(conn.id, "manual", deps)).toBe("skipped");
      await db.connection.update({ where: { id: conn.id }, data: { runningSince: null } });
    });

    it("picks the connections whose time has come or that were asked for, and no others", async () => {
      const shop = await row(a.businessId, "shopify");
      const facebook = await row(a.businessId, "meta_ads");
      const reset = (data: object) => db.connection.updateMany({ where: { businessId: a.businessId, source: { in: ["shopify", "meta_ads"] } }, data });
      const mine = async (now: Date) => (await dueConnections(now, 200)).filter((entry) => [shop.id, facebook.id].includes(entry.id)).sort((x, y) => x.id.localeCompare(y.id));

      await reset({ autoSync: true, syncRequestedAt: null, runningSince: null, nextRunAt: new Date("2026-11-20T00:00:00Z") });
      expect(await mine(new Date("2026-11-19T00:00:00Z"))).toEqual([]);
      expect((await mine(new Date("2026-11-20T00:00:01Z"))).map((entry) => entry.trigger)).toEqual(["schedule", "schedule"]);

      await reset({ autoSync: false });
      expect(await mine(new Date("2026-11-21T00:00:00Z"))).toEqual([]);

      await db.connection.update({ where: { id: facebook.id }, data: { syncRequestedAt: new Date() } });
      expect(await mine(new Date("2026-11-01T00:00:00Z"))).toEqual([{ id: facebook.id, trigger: "manual" }]);

      await db.connection.update({ where: { id: facebook.id }, data: { runningSince: new Date() } });
      expect(await mine(new Date("2026-11-21T00:00:00Z"))).toEqual([]);
      await reset({ autoSync: true, syncRequestedAt: null, runningSince: null });
    });

    it("lets a read that was cut off run again: at once after a restart, and after 45 minutes otherwise", async () => {
      const conn = await row(a.businessId, "meta_ads");
      const now = new Date("2026-11-14T12:00:00Z");
      await db.connection.update({ where: { id: conn.id }, data: { runningSince: new Date("2026-11-14T11:30:00Z") } });
      expect(await releaseLongRunning(now)).toBe(0);
      await db.connection.update({ where: { id: conn.id }, data: { runningSince: new Date("2026-11-14T11:10:00Z") } });
      expect(await releaseLongRunning(now)).toBeGreaterThanOrEqual(1);
      expect((await db.connection.findUniqueOrThrow({ where: { id: conn.id } })).runningSince).toBeNull();

      await db.connection.update({ where: { id: conn.id }, data: { runningSince: now } });
      expect(await recoverStuckSyncs()).toBeGreaterThanOrEqual(1);
      expect((await db.connection.findUniqueOrThrow({ where: { id: conn.id } })).runningSince).toBeNull();
    });

    it("starts what is due in the background and the read finishes", async () => {
      const conn = await row(a.businessId, "meta_ads");
      meta.jobs = [campaignJob([insight("2026-11-14", "410.00")])];
      clock = new Date(BASE.getTime() + 30 * 3_600_000);
      await db.connection.update({ where: { id: conn.id }, data: { syncRequestedAt: clock, runningSince: null } });

      const started = await syncTick(deps);
      expect(started).toBeGreaterThanOrEqual(1);
      const stopAt = Date.now() + 60_000;
      for (;;) {
        const now = await db.connection.findUniqueOrThrow({ where: { id: conn.id } });
        if (!now.runningSince && !now.syncRequestedAt && now.lastSyncAt?.getTime() === clock.getTime()) break;
        if (Date.now() > stopAt) throw new Error("The background read didn't finish.");
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      const metrics = await db.adMetric.findMany({ where: { campaign: { channel: { businessId: a.businessId } }, date: new Date("2026-11-14T00:00:00Z") } });
      expect(metrics.map((metric) => Number(metric.spend))).toEqual([410]);
    });
  });

  describe("asking for a read, and changing how often", () => {
    it("queues one read at a time", async () => {
      const conn = await row(a.businessId, "meta_ads");
      await db.connection.update({ where: { id: conn.id }, data: { syncRequestedAt: null, runningSince: null } });
      expect(await requestSync(ownerA, conn.id)).toEqual({ queued: true });
      expect(await requestSync(ownerA, conn.id)).toEqual({ queued: false });
      expect((await listConnections(a.businessId)).find((entry) => entry.id === conn.id)).toMatchObject({ syncRequested: true, nextRun: "as soon as the importer is free" });
      await db.connection.update({ where: { id: conn.id }, data: { syncRequestedAt: null } });
    });

    it("asks for every idle readable connection, and not the others", async () => {
      await db.connection.updateMany({ where: { businessId: a.businessId }, data: { syncRequestedAt: null, runningSince: null } });
      const meta = await row(a.businessId, "meta_ads");
      await db.connection.update({ where: { id: meta.id }, data: { runningSince: new Date() } });
      expect(await requestSyncAll(ownerA)).toEqual({ queued: 1 });
      expect((await row(a.businessId, "prozo")).syncRequestedAt).toBeNull();
      await db.connection.updateMany({ where: { businessId: a.businessId }, data: { syncRequestedAt: null, runningSince: null } });
    });

    it("changes the schedule, logs it, and doesn't log a change that changes nothing", async () => {
      const conn = await row(a.businessId, "meta_ads");
      await setSchedule(ownerA, conn.id, { autoSync: true, intervalMinutes: 180 });
      await setSchedule(ownerA, conn.id, { autoSync: true, intervalMinutes: 180 });
      expect(await db.connection.findUniqueOrThrow({ where: { id: conn.id } })).toMatchObject({ autoSync: true, intervalMinutes: 180 });
      await expect(setSchedule(ownerA, conn.id, { autoSync: true, intervalMinutes: 5 })).rejects.toThrow(/how often/i);
      const logged = await db.auditLog.findMany({ where: { businessId: a.businessId, action: "connection.schedule" } });
      expect(logged).toHaveLength(1);
      const feed = await listActivity(a.businessId, { kind: "settings", userId: null, range: null, q: "", page: 1 }, "Asia/Kolkata");
      expect(feed.rows.map((entry) => entry.text)).toContain("Set Meta Ads (1234567890) to be read every 3 hours");
    });
  });

  describe("removing a connection", () => {
    it("deletes the key and its reads, keeps what was imported, and logs it", async () => {
      const conn = await row(a.businessId, "meta_ads");
      const imports = await db.import.count({ where: { businessId: a.businessId } });
      const metrics = await db.adMetric.count({ where: { campaign: { channel: { businessId: a.businessId } } } });
      expect(metrics).toBeGreaterThan(0);
      await removeConnection(ownerA, conn.id);
      expect(await db.connection.findUnique({ where: { id: conn.id } })).toBeNull();
      expect(await db.syncRun.count({ where: { connectionId: conn.id } })).toBe(0);
      expect(await db.import.count({ where: { businessId: a.businessId } })).toBe(imports);
      expect(await db.adMetric.count({ where: { campaign: { channel: { businessId: a.businessId } } } })).toBe(metrics);
      const feed = await listActivity(a.businessId, { kind: "settings", userId: null, range: null, q: "", page: 1 }, "Asia/Kolkata");
      expect(feed.rows.map((entry) => entry.text)).toContain("Removed the Meta Ads connection (1234567890)");
    });
  });
});
