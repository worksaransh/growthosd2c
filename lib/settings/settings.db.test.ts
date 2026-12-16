// The business settings, the activity log and the integrations status against the database: who may change what, what is refused, that
// every change is written to the audit log in words, that the log filters and pages correctly and never shows another business's entries.
import { ALL_PERMISSIONS } from "@/lib/access/permissions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTIVITY_PAGE_SIZE, listActivity, parseActivityFilter } from "@/lib/access/activity";
import { AccessError } from "@/lib/access/errors";
import { describeAudit } from "@/lib/access/audit-text";
import { db } from "@/lib/db";
import { EXPORTS } from "@/lib/export/catalog";
import { sheetToCsv } from "@/lib/export/csv";
import { buildExport } from "@/lib/export/datasets";
import { documentToXlsx } from "@/lib/export/xlsx";
import { windowOf } from "@/lib/metrics/period";
import { productsCsv } from "@/lib/samples/products";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { expectWorkbookToAgree } from "@/tests/export-workbook";
import { readBusinessSettings, updateBusiness, type SettingsActor } from "./business";
import { integrationStatus } from "./integrations";

const TZ = "Asia/Kolkata";
const actorOf = (tenant: Tenant, permissions: SettingsActor["permissions"] = ["admin.users"]): SettingsActor => ({ id: tenant.userId, businessId: tenant.businessId, permissions });

async function refusal(work: Promise<unknown>): Promise<AccessError> {
  try {
    await work;
  } catch (error) {
    expect(error).toBeInstanceOf(AccessError);
    return error as AccessError;
  }
  throw new Error("expected a refusal");
}

describe("changing the business's settings", () => {
  let tenant: Tenant;
  let other: Tenant;
  beforeAll(async () => {
    tenant = await createTenant("settings");
    other = await createTenant("settings-other");
  });
  afterAll(async () => {
    await tenant?.dispose();
    await other?.dispose();
  });

  it("starts from the defaults a business is made with", async () => {
    expect(await readBusinessSettings(tenant.businessId)).toEqual({ name: "TEST settings", currency: "INR", timezone: "Asia/Kolkata", financialYearStart: 4 });
  });

  it("changes the name, the time zone and the financial-year start, and writes the audit entry in words", async () => {
    expect(await updateBusiness(actorOf(tenant), { name: "  Company   Office ", timezone: "UTC", financialYearStart: "1" })).toEqual({ changed: true });
    expect(await readBusinessSettings(tenant.businessId)).toMatchObject({ name: "Your Company", timezone: "UTC", financialYearStart: 1 });
    const entry = await db.auditLog.findFirstOrThrow({ where: { userId: tenant.userId, action: "business.settings_changed" } });
    expect(describeAudit({ action: entry.action, before: entry.beforeJson, after: entry.afterJson })).toBe(
      "Changed the business settings: name TEST settings → Your Company; time zone Asia/Kolkata → UTC; financial year starts in April → January",
    );
  });

  it("does nothing, and writes nothing, when nothing changes", async () => {
    const before = await db.auditLog.count({ where: { userId: tenant.userId, action: "business.settings_changed" } });
    expect(await updateBusiness(actorOf(tenant), { name: "Your Company", timezone: "UTC", financialYearStart: 1 })).toEqual({ changed: false });
    expect(await db.auditLog.count({ where: { userId: tenant.userId, action: "business.settings_changed" } })).toBe(before);
  });

  it("accepts India's time zone by the name this app has always used", async () => {
    expect(await updateBusiness(actorOf(tenant), { name: "Your Company", timezone: "Asia/Kolkata", financialYearStart: 4 })).toEqual({ changed: true });
    expect((await readBusinessSettings(tenant.businessId)).timezone).toBe("Asia/Kolkata");
  });

  it("refuses people who can't manage accounts, and what makes no sense, changing nothing", async () => {
    const before = await readBusinessSettings(tenant.businessId);
    for (const permissions of [[], ["view.revenue"], ["manage.costs"]] as const) {
      expect((await refusal(updateBusiness(actorOf(tenant, [...permissions]), { name: "Hijacked", timezone: "UTC", financialYearStart: 1 }))).status).toBe(403);
    }
    const bad = async (input: object, pattern: RegExp) => {
      const error = await refusal(updateBusiness(actorOf(tenant), { name: "Fine Name", timezone: "UTC", financialYearStart: 4, ...input }));
      expect(error.status).toBe(400);
      expect(error.message).toMatch(pattern);
    };
    await bad({ name: "X" }, /at least two characters/);
    await bad({ timezone: "Mars/Olympus" }, /time zone from the list/);
    await bad({ timezone: "asia/kolkata" }, /time zone from the list/);
    await bad({ financialYearStart: 13 }, /month your financial year starts/);
    expect(await readBusinessSettings(tenant.businessId)).toEqual(before);
  });

  it("changes only its own business", async () => {
    await updateBusiness(actorOf(tenant), { name: "Only Mine", timezone: "UTC", financialYearStart: 7 });
    expect(await readBusinessSettings(other.businessId)).toMatchObject({ name: "TEST settings-other", timezone: "Asia/Kolkata", financialYearStart: 4 });
  });
});

describe("the activity log", () => {
  let tenant: Tenant;
  let other: Tenant;
  let second: { id: string; email: string };
  const mine = (over: Partial<Parameters<typeof listActivity>[1]> = {}) => listActivity(tenant.businessId, { ...parseActivityFilter({}), ...over }, TZ);

  beforeAll(async () => {
    tenant = await createTenant("activity");
    other = await createTenant("activity-other");
    second = await db.user.create({ data: { businessId: tenant.businessId, email: `second-${Date.now()}@d2c.local`, passwordHash: "x", isActive: true, memberships: { create: { businessId: tenant.businessId } } }, select: { id: true, email: true } });
    const at = (iso: string) => new Date(iso);
    const entries = [
      { userId: tenant.userId, action: "user.created", entity: "user", entityId: "u-1", afterJson: { email: "priya@company.example", roles: ["Finance"] }, createdAt: at("2026-10-01T05:00:00Z") },
      { userId: tenant.userId, action: "cost.set", entity: "cost_rule", entityId: "cogs:sku:PEN-1", afterJson: { subject: "product cost of PEN-1", amountText: "₹62 per unit", from: "the start" }, createdAt: at("2026-10-05T05:00:00Z") },
      { userId: second.id, action: "expense.created", entity: "expense", entityId: "e-1", afterJson: { text: "Rent, ₹45,000 a month" }, createdAt: at("2026-10-10T05:00:00Z") },
      { userId: second.id, action: "export.downloaded", entity: "export", entityId: "revenue-daily", afterJson: { format: "csv", from: "2026-10-01", to: "2026-10-31" }, createdAt: at("2026-10-15T05:00:00Z") },
      // 19:00 UTC on 31 October is 00:30 on 1 November in India.
      { userId: tenant.userId, action: "import.cancelled", entity: "import", entityId: "i-1", beforeJson: { fileName: "orders.csv" }, createdAt: at("2026-10-31T19:00:00Z") },
    ];
    for (const entry of entries) await db.auditLog.create({ data: { ...entry, businessId: tenant.businessId } });
    await db.auditLog.create({ data: { userId: other.userId, businessId: other.businessId, action: "user.created", entity: "user", entityId: "theirs", afterJson: { email: "stranger@else.example", roles: ["Owner"] }, createdAt: at("2026-10-02T05:00:00Z") } });
  });
  afterAll(async () => {
    await db.auditLog.deleteMany({ where: { userId: second.id } });
    await db.user.delete({ where: { id: second.id } });
    await tenant?.dispose();
    await other?.dispose();
  });

  it("lists the business's entries, newest first, each in plain words, and none of another business's", async () => {
    const log = await mine();
    expect(log.total).toBe(5);
    expect(log.rows.map((row) => row.action)).toEqual(["import.cancelled", "export.downloaded", "expense.created", "cost.set", "user.created"]);
    expect(log.rows.map((row) => row.text)).toEqual([
      "Cancelled the upload of orders.csv",
      "Downloaded revenue-daily as CSV for 2026-10-01 to 2026-10-31",
      "Added the expense Rent, ₹45,000 a month",
      "Set the product cost of PEN-1 to ₹62 per unit from the start",
      "Created the account priya@company.example (Finance)",
    ]);
    expect(log.rows.every((row) => row.who !== "stranger@else.example")).toBe(true);
    expect(JSON.stringify(log.rows)).not.toContain("stranger");
  });

  it("filters by the kind of change", async () => {
    expect((await mine({ kind: "costs" })).rows.map((row) => row.action)).toEqual(["expense.created", "cost.set"]);
    expect((await mine({ kind: "access" })).rows.map((row) => row.action)).toEqual(["user.created"]);
    expect((await mine({ kind: "imports" })).rows.map((row) => row.action)).toEqual(["import.cancelled"]);
    expect((await mine({ kind: "downloads" })).rows.map((row) => row.action)).toEqual(["export.downloaded"]);
    expect((await mine({ kind: "settings" })).total).toBe(0);
  });

  it("filters by person, and by a word in the action, the person or what it was about", async () => {
    expect((await mine({ userId: second.id })).rows.map((row) => row.action)).toEqual(["export.downloaded", "expense.created"]);
    expect((await mine({ q: "cost" })).rows.map((row) => row.action)).toEqual(["cost.set"]);
    expect((await mine({ q: "revenue-daily" })).rows.map((row) => row.action)).toEqual(["export.downloaded"]);
    expect((await mine({ q: second.email.slice(0, 8) })).total).toBe(2);
    expect((await mine({ q: "ZZZ-nothing" })).total).toBe(0);
  });

  it("filters by days in the business's time zone, both ends included", async () => {
    expect((await mine({ range: { from: "2026-10-05", to: "2026-10-15" } })).rows.map((row) => row.action)).toEqual(["export.downloaded", "expense.created", "cost.set"]);
    // The entry at 19:00 UTC on the 31st is the 1st of November in India.
    expect((await mine({ range: { from: "2026-11-01", to: "2026-11-01" } })).rows.map((row) => row.action)).toEqual(["import.cancelled"]);
    expect((await mine({ range: { from: "2026-10-31", to: "2026-10-31" } })).total).toBe(0);
  });

  it("pages in fifties, with the last page the remainder, and clamps a page that is too high", async () => {
    const total = ACTIVITY_PAGE_SIZE * 2 + 20;
    await db.auditLog.createMany({
      data: Array.from({ length: total }, (_, i) => ({ userId: tenant.userId, businessId: tenant.businessId, action: "cost.removed", entity: "cost_rule", entityId: `r-${i}`, beforeJson: { subject: "cost", amountText: "₹1", from: "the start" }, createdAt: new Date(Date.UTC(2026, 8, 1, 0, 0, i)) })),
    });
    const first = await mine({ kind: "costs" });
    expect(first.pages).toBe(3);
    expect(first.rows).toHaveLength(ACTIVITY_PAGE_SIZE);
    expect(first.total).toBe(total + 2);
    const last = await mine({ kind: "costs", page: 3 });
    expect(last.rows).toHaveLength(22);
    expect((await mine({ kind: "costs", page: 99 })).page).toBe(3);
    const ids = new Set([...(await mine({ kind: "costs", page: 1 })).rows, ...(await mine({ kind: "costs", page: 2 })).rows, ...last.rows].map((row) => row.id));
    expect(ids.size).toBe(total + 2);
  });

  it("builds the download for the chosen dates: only this business's entries, in words, for people who manage accounts", async () => {
    expect(EXPORTS["activity-log"].access).toBe("admin.users");
    const range = { from: "2026-10-01", to: "2026-10-31" };
    const document = await buildExport("activity-log", {
      businessId: tenant.businessId,
      businessName: "TEST activity",
      timeZone: TZ,
      range,
      window: windowOf(range, TZ),
      personal: true,
      granted: new Set(ALL_PERMISSIONS),
      requestedBy: "admin@example.com",
      generatedAt: new Date("2026-11-05T10:00:00Z"),
      coverage: null,
      adCoverage: null,
      shipmentCoverage: null,
      paymentCoverage: null,
      sampleImports: 0,
    });
    expect(document.sheets[0].rows.map((row) => row.action)).toEqual(["export.downloaded", "expense.created", "cost.set", "user.created"]);
    expect(document.sheets[0].rows[0].what).toBe("Downloaded revenue-daily as CSV for 2026-10-01 to 2026-10-31");
    expect(new Map(document.notes).get("Period")).toBe("1–31 Oct 2026");
    expect(JSON.stringify(document)).not.toContain("stranger");
    // Both file formats carry every row.
    expectWorkbookToAgree(await documentToXlsx(document), document);
    const csvLines = sheetToCsv(document.sheets[0], TZ).replace(/^﻿/, "").trimEnd().split("\r\n");
    expect(csvLines).toHaveLength(1 + document.sheets[0].rows.length);
  });
});

describe("the integrations status", () => {
  it("says what has come in from each source, which reports are read and when the last file arrived", async () => {
    const tenant = await createTenant("integrations");
    try {
      const blank = await integrationStatus(tenant.businessId);
      expect(blank.map((entry) => entry.source.key)).toEqual(["shopify", "meta_ads", "google_ads", "prozo", "shiprocket", "delhivery", "payu"]);
      expect(blank.every((entry) => entry.imports === 0 && entry.last === null)).toBe(true);

      await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(generateOrders().orders.slice(0, 30)) });
      await importFile(tenant, { source: "shopify", reportType: "products", fileName: "SAMPLE-shopify-products.csv", content: productsCsv() });
      const status = await integrationStatus(tenant.businessId);
      const shopify = status.find((entry) => entry.source.key === "shopify")!;
      expect(shopify.imports).toBe(2);
      expect(shopify.reports.sort()).toEqual(["Orders", "Products"]);
      // The Inventory export is read (it feeds the Inventory screens); the customers and refunds exports are only stored.
      expect(shopify.readable).toEqual(expect.arrayContaining(["Orders", "Products", "Inventory"]));
      expect(shopify.storedOnly).toEqual(["Customers", "Refunds"]);
      expect(shopify.last).toMatchObject({ fileName: "SAMPLE-shopify-products.csv", by: expect.stringContaining("@d2c.local") });
      const prozo = status.find((entry) => entry.source.key === "prozo")!;
      expect(prozo.imports).toBe(0);
      expect(prozo.readable).toEqual(["Shipments", "NDR", "Stock"]);
      expect(prozo.storedOnly).toEqual(expect.arrayContaining(["Stock movement", "Purchases / inbound", "Warehouses"]));
      expect(prozo.storedOnly).not.toContain("Stock");
      expect(prozo.storedOnly).not.toContain("NDR"); // the NDR report is read now (it adds the courier's reasons to parcels)
    } finally {
      await tenant.dispose();
    }
  });
});
