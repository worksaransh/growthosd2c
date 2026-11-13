// Alerts against the database: the figures each alert watches against the generated records' own, thresholds crossed and the wording of
// what was found, an alert kept (not repeated) while the figure stays over, closed when it comes back, left alone when the figure can't
// be trusted, who may set and see which, the downloads, and that several checks at once open each alert only once.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { listActivity, parseActivityFilter } from "@/lib/access/activity";
import { describeAudit } from "@/lib/access/audit-text";
import { AccessError } from "@/lib/access/errors";
import { type PermissionKey, ALL_PERMISSIONS } from "@/lib/access/permissions";
import type { MetricsContext } from "@/lib/dashboard/context";
import { loadBlended } from "@/lib/dashboard/marketing-data";
import { loadPayments } from "@/lib/dashboard/payments-data";
import { loadProfit } from "@/lib/dashboard/profit-data";
import { db } from "@/lib/db";
import { EXPORTS } from "@/lib/export/catalog";
import { buildExport, type ExportContext } from "@/lib/export/datasets";
import { formatRange, type DateRange } from "@/lib/date-range";
import { formatPercent } from "@/lib/format";
import { intersectCoverage } from "@/lib/metrics/coverage";
import { adCoverage } from "@/lib/metrics/marketing";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { paymentCoverage } from "@/lib/metrics/payments";
import { windowOf } from "@/lib/metrics/period";
import { orderCoverage } from "@/lib/metrics/sales";
import { SAMPLE_PRODUCTS } from "@/lib/samples/catalog";
import { adsTruth, generateAds, googleCsv, metaCsv, rollUpToCampaigns } from "@/lib/samples/ads";
import { generatePayu, payuTruth, refundsCsv, settlementsCsv, transactionsCsv } from "@/lib/samples/payu";
import { generateShipments, prozoCsv, shipmentsTruth } from "@/lib/samples/prozo";
import { generateOrders, salesTruth, shopifyCsv } from "@/lib/samples/shopify";
import { setProductCosts, type CostActor } from "@/lib/costs/service";
import { createTenant, importFile, rollback, type Tenant } from "@/tests/db/harness";
import { evaluateAlerts, refreshAllAlerts, thresholdsOf, type Evaluation } from "./evaluate";
import { windowsOf } from "./measure";
import { type RuleKey } from "./rules";
import { allAlerts, openAlertCount, openAlerts, removeThreshold, resolvedAlerts, setThreshold, visibleRules, type AlertsActor } from "./service";

const TZ = "Asia/Kolkata";
// "Today" for every check: twelve days after the last day the sample files cover (31 October), so the data-age alert has something to say.
const NOW = new Date("2026-11-12T08:00:00Z");
/** Moves the made-up clock on by whole minutes (all inside the same day), so something raised earlier can be told from something raised later. */
const later = (minutes: number) => vi.setSystemTime(new Date(NOW.getTime() + minutes * 60_000));

const { orders } = generateOrders();
const { meta, google } = generateAds();
const metaCampaigns = rollUpToCampaigns(meta);
const { shipments } = generateShipments(orders);
const payu = generatePayu(orders);

const actorOf = (tenant: Tenant, permissions: readonly PermissionKey[] = ALL_PERMISSIONS): AlertsActor => ({ id: tenant.userId, businessId: tenant.businessId, permissions });
const granted = (...keys: PermissionKey[]): ReadonlySet<PermissionKey> => new Set(keys);

async function refusal(work: Promise<unknown>): Promise<AccessError> {
  try {
    await work;
  } catch (error) {
    expect(error).toBeInstanceOf(AccessError);
    return error as AccessError;
  }
  throw new Error("expected a refusal");
}

describe("alerts, against the imported sample data", () => {
  let tenant: Tenant;
  let other: Tenant;
  let metaImport: string;
  let googleImport: string;
  let admin: AlertsActor;

  beforeAll(async () => {
    // Only the clock's date is made up: the database and its timers run as they are.
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    tenant = await createTenant("alerts");
    other = await createTenant("alerts-other");
    admin = actorOf(tenant);
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    metaImport = (await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaigns, "campaign") })).importId;
    googleImport = (await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-campaigns.csv", content: googleCsv(google) })).importId;
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(payu.transactions) });
    await importFile(tenant, { source: "payu", reportType: "refunds", fileName: "SAMPLE-payu-refunds.csv", content: refundsCsv(payu.refunds) });
    await importFile(tenant, { source: "payu", reportType: "settlement", fileName: "SAMPLE-payu-settlement.csv", content: settlementsCsv(payu.settlements) });
    const costs: CostActor = { id: tenant.userId, businessId: tenant.businessId, permissions: ["manage.costs"] };
    await setProductCosts(costs, SAMPLE_PRODUCTS.map((product) => ({ sku: product.sku, value: String(product.cost), effectiveFrom: "2000-01-01" })));
  }, 600_000);

  afterAll(async () => {
    vi.useRealTimers();
    await tenant?.dispose();
    await other?.dispose();
  });

  // ── The figures ──────────────────────────────────────────────────────────────────────────────

  describe("the figures each alert watches", () => {
    let evaluation: Evaluation;
    const one = (key: RuleKey) => evaluation.results.filter((result) => result.rule.key === key);

    beforeAll(async () => {
      evaluation = await evaluateAlerts(tenant.businessId, NOW);
    }, 300_000);

    it("lists every rule, off, and raises nothing while no threshold is set", async () => {
      expect(evaluation.results.filter((result) => result.rule.key !== "data_age_max_days")).toHaveLength(11);
      expect(one("data_age_max_days")).toHaveLength(6);
      expect(evaluation.results.every((result) => result.state === "off")).toBe(true);
      expect(await db.alert.count({ where: { businessId: tenant.businessId } })).toBe(0);
    });

    it("net revenue: the latest 7 days of orders against the 7 before, as the generated orders add up", async () => {
      const coverage = (await orderCoverage(tenant.businessId, TZ))!;
      const { window, compare } = windowsOf(coverage, 7);
      const [result] = one("net_revenue_fall_pct");
      expect(result.measured.window).toEqual(window);
      expect(result.measured.compare).toEqual(compare);
      expect(result.measured.status).toBe("calculated");
      expect(result.measured.value).toBeCloseTo(salesTruth(orders, window.from, window.to).netRevenue, 2);
      expect(result.measured.previous).toBeCloseTo(salesTruth(orders, compare.from, compare.to).netRevenue, 2);
    });

    it("cancellation rate: cancelled orders over orders placed in the same 7 days", async () => {
      const coverage = (await orderCoverage(tenant.businessId, TZ))!;
      const { window } = windowsOf(coverage, 7);
      const truth = salesTruth(orders, window.from, window.to);
      expect(one("cancellation_rate_max_pct")[0].measured.value).toBeCloseTo(truth.cancelledOrders / truth.orders, 10);
    });

    it("ad spend and MER: both platforms' spend, and Shopify's net revenue over it, for the days both files cover", async () => {
      const ads = await adCoverage(tenant.businessId);
      const orderDays = await orderCoverage(tenant.businessId, TZ);
      const spendWindow = windowsOf(ads!, 7);
      const spend = (range: DateRange) => adsTruth(metaCampaigns, range.from, range.to).spend + adsTruth(google, range.from, range.to).spend;
      const [spendResult] = one("ad_spend_rise_pct");
      expect(spendResult.measured.window).toEqual(spendWindow.window);
      expect(spendResult.measured.value).toBeCloseTo(spend(spendWindow.window), 2);
      expect(spendResult.measured.previous).toBeCloseTo(spend(spendWindow.compare), 2);

      const merWindow = windowsOf(intersectCoverage([orderDays, ads])!, 7);
      const [merResult] = one("mer_min");
      expect(merResult.measured.window).toEqual(merWindow.window);
      expect(merResult.measured.value).toBeCloseTo(salesTruth(orders, merWindow.window.from, merWindow.window.to).netRevenue / spend(merWindow.window), 6);
    });

    it("payment success rate: successful payments over those that succeeded, failed or were backed out of", async () => {
      const coverage = (await paymentCoverage(tenant.businessId, TZ))!;
      const { window } = windowsOf(coverage, 7);
      const truth = payuTruth(payu, window.from, window.to);
      const [result] = one("payment_success_min_pct");
      expect(result.measured.window).toEqual(window);
      expect(result.measured.value).toBeCloseTo(truth.success / (truth.success + truth.failed + truth.cancelled), 10);
    });

    it("RTO rate: parcels returned over parcels whose journey has ended, over the latest 30 days of pickups", async () => {
      const coverage = (await shipmentCoverage(tenant.businessId, TZ))!;
      const { window } = windowsOf(coverage, 30);
      const truth = shipmentsTruth(shipments, window.from, window.to);
      const [result] = one("rto_rate_max_pct");
      expect(result.measured.window).toEqual(window);
      expect(result.measured.value).toBeCloseTo(truth.rto / (truth.delivered + truth.rto), 10);
    });

    it("CAC, gateway fee rate and contribution margin: exactly what the screen shows for the same days", async () => {
      const ctxFor = (window: DateRange, compare: DateRange): MetricsContext => ({
        user: { businessId: tenant.businessId },
        timeZone: TZ,
        scope: { range: window, compare },
        current: windowOf(window, TZ),
        previous: windowOf(compare, TZ),
      });
      const ordersCov = (await orderCoverage(tenant.businessId, TZ))!;
      const adsCov = (await adCoverage(tenant.businessId))!;
      const payCov = (await paymentCoverage(tenant.businessId, TZ))!;

      const cacWindows = windowsOf(intersectCoverage([ordersCov, adsCov])!, 30);
      const cacTile = (await loadBlended(ctxFor(cacWindows.window, cacWindows.compare))).tiles.cac;
      const [cac] = one("cac_max");
      expect(cac.measured.value).toBe(cacTile.value);
      expect(cac.measured.status).toBe(cacTile.status);

      const feeWindows = windowsOf(payCov, 30);
      const feeTile = (await loadPayments(ctxFor(feeWindows.window, feeWindows.compare))).tiles.fee_rate;
      const [fee] = one("gateway_fee_rate_max_pct");
      expect(fee.measured.value).toBe(feeTile.value);

      const marginWindows = windowsOf(ordersCov, 30);
      const marginTile = (await loadProfit(ctxFor(marginWindows.window, marginWindows.compare))).tiles.margin;
      const [margin] = one("contribution_margin_min_pct");
      expect(margin.measured.value).toBe(marginTile.value);
      expect(margin.measured.status).toBe(marginTile.status);
      // A margin the screen labels Partial is not a figure to raise an alert from.
      if (marginTile.status === "partial" || marginTile.status === "missing") expect(margin.measured.reason).toBeTruthy();
    });

    it("data age: days since the last day each source has figures for, one result per source", () => {
      const results = one("data_age_max_days");
      expect(results.map((result) => result.entityRef)).toEqual(["source:orders", "source:meta", "source:google", "source:shipments", "source:payments", "source:stock"]);
      expect(results.map((result) => result.entityLabel)).toEqual(["Shopify orders", "Meta Ads", "Google Ads", "Prozo shipments", "PayU payments", "Stock count"]);
      for (const result of results.slice(0, 5)) {
        expect(result.measured.status).toBe("actual");
        expect(result.measured.value).toBeGreaterThanOrEqual(10);
        expect(result.measured.value).toBeLessThanOrEqual(13);
      }
      expect(results[0].measured.value).toBe(12);
      // No stock file was imported: nothing to be old.
      expect(results[5].measured).toMatchObject({ value: null, status: "missing", reason: "Nothing from Stock count is imported." });
    });
  });

  // ── Thresholds, and what each one raises ─────────────────────────────────────────────────────

  describe("setting thresholds", () => {
    it("refuses people who can't manage alerts, and figures a person can't see, and what makes no sense", async () => {
      expect((await refusal(setThreshold(actorOf(tenant, ["view.alerts", "view.payments"]), "payment_success_min_pct", "90"))).status).toBe(403);
      // An Owner-level person who can't see profitability can't set an alert on it.
      const noMargin = actorOf(tenant, ["manage.alerts", "view.alerts", "view.payments"]);
      expect((await refusal(setThreshold(noMargin, "contribution_margin_min_pct", "20"))).status).toBe(403);
      expect((await refusal(setThreshold(admin, "not_an_alert", "20"))).status).toBe(400);
      expect((await refusal(setThreshold(admin, "payment_success_min_pct", "abc"))).message).toMatch(/Enter a number from 1% to 100%/);
      expect((await refusal(setThreshold(admin, "payment_success_min_pct", "150"))).status).toBe(400);
      expect((await refusal(setThreshold(admin, "data_age_max_days", "2.5"))).message).toMatch(/whole number/);
      expect(await db.businessRule.count({ where: { businessId: tenant.businessId } })).toBe(0);
      expect(await db.auditLog.count({ where: { userId: tenant.userId, action: { startsWith: "alert_rule." } } })).toBe(0);
      expect((await refusal(removeThreshold(actorOf(tenant, ["view.alerts"]), "payment_success_min_pct"))).status).toBe(403);
    });

    it("a threshold above the real payment success rate raises one alert, worded from the real figures", async () => {
      const coverage = (await paymentCoverage(tenant.businessId, TZ))!;
      const { window } = windowsOf(coverage, 7);
      const truth = payuTruth(payu, window.from, window.to);
      const rate = truth.success / (truth.success + truth.failed + truth.cancelled);
      expect(rate).toBeLessThan(0.99);

      expect(await setThreshold(admin, "payment_success_min_pct", "99")).toEqual({ changed: true });
      const open = await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS));
      expect(open).toHaveLength(1);
      expect(open[0].message).toBe(`Payment success rate for ${formatRange(window)} was ${formatPercent(rate)}, below your threshold of 99%.`);
      expect(open[0]).toMatchObject({ severity: "critical", about: null, resolvedAt: null, threshold: 99 });
      expect(open[0].rule.href).toBe("/payments/payment-success");
      expect(await openAlertCount(tenant.businessId, granted(...ALL_PERMISSIONS))).toBe(1);
      expect(await thresholdsOf(tenant.businessId)).toEqual(new Map([["payment_success_min_pct", 99]]));
    });

    it("the same alert stays open and keeps the time it was raised while the figure stays over, and is reworded when the threshold moves", async () => {
      const [first] = await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS));
      later(10);
      // A check that finds nothing new changes nothing, and says so (the screen reloads its sidebar count only when it isn't zero).
      expect((await evaluateAlerts(tenant.businessId)).changes).toBe(0);
      later(20);
      expect((await evaluateAlerts(tenant.businessId)).changes).toBe(0);
      expect(await db.alert.count({ where: { businessId: tenant.businessId, type: "payment_success_min_pct" } })).toBe(1);

      later(25);
      await setThreshold(admin, "payment_success_min_pct", "98.5");
      const [again] = await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS));
      expect(again.id).toBe(first.id);
      expect(again.triggeredAt).toEqual(first.triggeredAt);
      expect(again.message).toMatch(/below your threshold of 98\.5%\.$/);
      expect(again.message).not.toBe(first.message);
    });

    it("closes the alert, with the reason, when the figure is back inside the threshold; a later crossing is a new alert", async () => {
      const [open] = await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS));
      later(40);
      await setThreshold(admin, "payment_success_min_pct", "50");
      expect(await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).toHaveLength(0);
      const closed = await resolvedAlerts(tenant.businessId, granted(...ALL_PERMISSIONS), 30, 50, NOW);
      expect(closed).toHaveLength(1);
      expect(closed[0].id).toBe(open.id);
      expect(closed[0].resolvedAt).not.toBeNull();
      expect(closed[0].resolvedReason).toMatch(/^Payment success rate for .* was \d+\.\d%, back within your threshold\.$/);
      expect(closed[0].resolvedAt!.getTime()).toBeGreaterThan(closed[0].triggeredAt.getTime());

      later(50);
      await setThreshold(admin, "payment_success_min_pct", "99");
      const reopened = await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS));
      expect(reopened).toHaveLength(1);
      expect(reopened[0].id).not.toBe(open.id);
      expect(await db.alert.count({ where: { businessId: tenant.businessId, type: "payment_success_min_pct" } })).toBe(2);
    });

    it("an alert on a fall names both periods and the percentage, and is raised exactly when the shown fall is over the threshold", async () => {
      const coverage = (await orderCoverage(tenant.businessId, TZ))!;
      const { window, compare } = windowsOf(coverage, 7);
      const now = salesTruth(orders, window.from, window.to).netRevenue;
      const before = salesTruth(orders, compare.from, compare.to).netRevenue;
      const fell = Math.round(((before - now) / before) * 1000) / 10;

      later(30);
      await setThreshold(admin, "net_revenue_fall_pct", "1");
      const alert = (await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).find((entry) => entry.rule.key === "net_revenue_fall_pct");
      if (fell > 1) {
        expect(alert).toBeDefined();
        expect(alert!.message).toContain(`${fell.toFixed(1)}% lower than the 7 days before (${formatRange(compare)}: ₹`);
        expect(alert!.message).toContain(`Net revenue for ${formatRange(window)} was ₹`);
        expect(alert!.message).toMatch(/Your threshold is a fall of more than 1%.$/);
        expect(alert!.severity).toBe("critical");
      } else {
        expect(alert).toBeUndefined();
      }
    });

    it("data age: one alert per source that is older than the threshold, and none once it isn't", async () => {
      await setThreshold(admin, "data_age_max_days", "5");
      const stale = (await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).filter((entry) => entry.rule.key === "data_age_max_days");
      expect(stale.map((entry) => entry.about).sort()).toEqual(["Google Ads", "Meta Ads", "PayU payments", "Prozo shipments", "Shopify orders"]);
      const shopify = stale.find((entry) => entry.about === "Shopify orders")!;
      expect(shopify.message).toBe("Shopify orders: the latest day imported is 31 Oct 2026, 12 days ago. Your threshold is more than 5 days.");
      expect(shopify.severity).toBe("warning");
      expect(shopify.rule.href).toBe("/data/import-history");

      await setThreshold(admin, "data_age_max_days", "12");
      expect((await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).some((entry) => entry.rule.key === "data_age_max_days")).toBe(false);
      const closed = (await resolvedAlerts(tenant.businessId, granted(...ALL_PERMISSIONS), 30, 50, NOW)).filter((entry) => entry.rule.key === "data_age_max_days");
      expect(closed).toHaveLength(5);
      expect(closed[0].resolvedReason).toMatch(/back within your threshold\.$/);
    });

    it("removing a threshold closes its alert and says why; removing what was never set changes nothing", async () => {
      expect(await removeThreshold(admin, "data_age_max_days")).toEqual({ changed: true });
      expect(await removeThreshold(admin, "data_age_max_days")).toEqual({ changed: false });
      await removeThreshold(admin, "payment_success_min_pct");
      const closed = (await resolvedAlerts(tenant.businessId, granted(...ALL_PERMISSIONS), 30, 50, NOW)).filter((entry) => entry.rule.key === "payment_success_min_pct");
      expect(closed.some((entry) => entry.resolvedReason === "The threshold was removed.")).toBe(true);
      expect(await db.businessRule.count({ where: { businessId: tenant.businessId, ruleKey: "payment_success_min_pct" } })).toBe(0);
    });

    it("writes every change to the audit log in words, and the activity log can show just those", async () => {
      const entries = await db.auditLog.findMany({ where: { userId: tenant.userId, action: { startsWith: "alert_rule." } }, orderBy: { createdAt: "asc" } });
      const words = entries.map((entry) => describeAudit({ action: entry.action, before: entry.beforeJson, after: entry.afterJson, entityId: entry.entityId }));
      expect(words[0]).toBe('Set the alert "Payment success rate falls below" to 99%');
      expect(words).toContain('Changed the alert "Payment success rate falls below" from 99% to 98.5%');
      expect(words).toContain('Removed the alert "Payment success rate falls below" (it was 99%)');
      expect(words).toContain('Set the alert "A source\'s latest file is more than this many days old" to 5 days');
      const log = await listActivity(tenant.businessId, { ...parseActivityFilter({ kind: "alerts" }) }, TZ);
      expect(log.total).toBe(entries.length);
      expect(log.rows.every((row) => row.action.startsWith("alert_rule."))).toBe(true);
    });
  });

  // ── Who sees what ────────────────────────────────────────────────────────────────────────────

  describe("who sees which alert", () => {
    beforeAll(async () => {
      for (const key of ["payment_success_min_pct", "rto_rate_max_pct", "mer_min"] as const) {
        // Thresholds every figure is on the wrong side of.
        await setThreshold(admin, key, key === "mer_min" ? "100" : key === "rto_rate_max_pct" ? "1" : "99");
      }
    }, 300_000);

    it("shows a person only the alerts about dashboards their role holds", async () => {
      const keys = async (...held: PermissionKey[]) => (await openAlerts(tenant.businessId, granted(...held))).map((alert) => alert.rule.key).sort();
      expect(await keys("view.alerts", "view.operations")).toEqual(["rto_rate_max_pct"]);
      expect(await keys("view.alerts", "view.payments")).toEqual(["payment_success_min_pct"]);
      expect(await keys("view.alerts", "view.operations", "view.payments", "view.marketing")).toEqual(["mer_min", "payment_success_min_pct", "rto_rate_max_pct"]);
      expect(await keys("view.alerts")).toEqual([]);
      expect(await openAlertCount(tenant.businessId, granted("view.alerts", "view.operations"))).toBe(1);
      // Without Alerts itself there is nothing to count.
      expect(await openAlertCount(tenant.businessId, granted("view.operations", "view.payments"))).toBe(0);
      const payments = (await allAlerts(tenant.businessId, granted("view.alerts", "view.payments"), 100)).map((alert) => alert.rule.key);
      expect(payments.length).toBeGreaterThan(0);
      expect(payments.every((key) => key === "payment_success_min_pct" || key === "data_age_max_days")).toBe(true);
      expect(visibleRules(granted("view.alerts")).map((rule) => rule.key)).toEqual(["data_age_max_days"]);
    });

    it("downloads leave out what the person may not see", async () => {
      const context = (held: PermissionKey[]): ExportContext => ({
        businessId: tenant.businessId,
        businessName: "TEST alerts",
        timeZone: TZ,
        range: { from: "2026-10-01", to: "2026-10-31" },
        window: windowOf({ from: "2026-10-01", to: "2026-10-31" }, TZ),
        personal: false,
        granted: granted(...held),
        requestedBy: "tester@example.com",
        generatedAt: NOW,
        coverage: null,
        adCoverage: null,
        shipmentCoverage: null,
        paymentCoverage: null,
        sampleImports: 0,
      });
      expect(EXPORTS.alerts.access).toBe("view.alerts");
      expect(EXPORTS["alert-rules"].access).toBe("view.alerts");

      const everything = await buildExport("alerts", context([...ALL_PERMISSIONS]));
      expect(everything.sheets[0].rows.map((row) => row.rule).sort()).toContain("RTO rate goes above");
      const some = await buildExport("alerts", context(["view.alerts", "view.operations"]));
      const someRules = new Set(some.sheets[0].rows.map((row) => row.rule));
      expect(someRules.has("RTO rate goes above")).toBe(true);
      expect([...someRules].every((rule) => rule === "RTO rate goes above" || rule === "A source's latest file is more than this many days old")).toBe(true);
      expect(new Map(some.notes).get("Who sees what")).toMatch(/Only alerts about figures/);

      const rulesAll = await buildExport("alert-rules", context([...ALL_PERMISSIONS]));
      expect(rulesAll.sheets[0].rows).toHaveLength(12);
      expect(rulesAll.sheets[0].rows.find((row) => row.rule === "RTO rate goes above")).toMatchObject({ threshold: 1, unit: "%", alertsWhen: "above 1%", screen: "RTO" });
      expect(rulesAll.sheets[0].rows.find((row) => row.rule === "Cancellation rate goes above")).toMatchObject({ threshold: null, alertsWhen: null });
      expect(rulesAll.sheets[0].rows.find((row) => row.rule === "Payment success rate falls below")).toMatchObject({ threshold: 99, alertsWhen: "below 99%" });
      const rulesFew = await buildExport("alert-rules", context(["view.alerts", "view.operations"]));
      expect(rulesFew.sheets[0].rows.map((row) => row.rule)).toEqual(["RTO rate goes above", "A source's latest file is more than this many days old"]);
    });

    it("keeps one business's alerts and thresholds from another", async () => {
      expect(await openAlerts(other.businessId, granted(...ALL_PERMISSIONS))).toHaveLength(0);
      expect(await thresholdsOf(other.businessId)).toEqual(new Map());
      const evaluation = await evaluateAlerts(other.businessId, NOW);
      // Nothing imported there: every figure is missing, so nothing is checked and nothing is raised.
      expect(evaluation.results.every((result) => result.state === "off")).toBe(true);
      expect(await db.alert.count({ where: { businessId: other.businessId } })).toBe(0);
    });
  });

  // ── Honest about what it can't check ─────────────────────────────────────────────────────────

  describe("when a figure can't be trusted", () => {
    it("leaves an open alert as it was, and says why it wasn't checked, when the ad files are rolled back", async () => {
      const [before] = (await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).filter((alert) => alert.rule.key === "mer_min");
      expect(before.message).toMatch(/^MER for .* was \d+\.\d{2}x, below your threshold of 100\.00x\.$/);

      // With Meta's file gone, MER is worked out on the platform that still has one (a blended figure covers the platforms in use): the
      // same alert, now with that figure.
      await rollback(tenant, metaImport);
      const [withGoogleOnly] = (await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).filter((alert) => alert.rule.key === "mer_min");
      expect(withGoogleOnly.id).toBe(before.id);
      expect(withGoogleOnly.resolvedAt).toBeNull();

      // With no ad file at all there is no MER to check: the alert is left exactly as the last check found it, not closed.
      await rollback(tenant, googleImport);
      const after = (await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).filter((alert) => alert.rule.key === "mer_min");
      expect(after).toHaveLength(1);
      expect(after[0].id).toBe(before.id);
      expect(after[0].message).toBe(withGoogleOnly.message);
      expect(after[0].resolvedAt).toBeNull();

      const evaluation = await evaluateAlerts(tenant.businessId, NOW);
      const mer = evaluation.results.find((result) => result.rule.key === "mer_min")!;
      expect(mer.state).toBe("unchecked");
      expect(mer.note).toBe("No ad reports have been imported yet.");
      expect(mer.measured.status).toBe("missing");
    });

    it("never raises an alert from a figure it can't check", async () => {
      // Ad spend has no files at all now: a rise can't be measured, so setting its threshold raises nothing and closes nothing.
      await setThreshold(admin, "ad_spend_rise_pct", "10");
      const evaluation = await evaluateAlerts(tenant.businessId, NOW);
      expect(evaluation.results.find((result) => result.rule.key === "ad_spend_rise_pct")!.state).toBe("unchecked");
      expect((await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).some((alert) => alert.rule.key === "ad_spend_rise_pct")).toBe(false);
    });

    it("checks again when files come back, and the same alert carries on", async () => {
      const [before] = (await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).filter((alert) => alert.rule.key === "mer_min");
      await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaigns, "campaign") });
      await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-campaigns.csv", content: googleCsv(google) });
      const [after] = (await openAlerts(tenant.businessId, granted(...ALL_PERMISSIONS))).filter((alert) => alert.rule.key === "mer_min");
      expect(after.id).toBe(before.id);
      expect(after.triggeredAt).toEqual(before.triggeredAt);
      const evaluation = await evaluateAlerts(tenant.businessId, NOW);
      expect(evaluation.results.find((result) => result.rule.key === "mer_min")!.state).toBe("crossed");
      expect(evaluation.results.find((result) => result.rule.key === "ad_spend_rise_pct")!.state).not.toBe("unchecked");
    });
  });

  // ── Several checks at once ───────────────────────────────────────────────────────────────────

  describe("checks that run together", () => {
    it("open each alert once, however many checks run at the same moment", async () => {
      await db.alert.deleteMany({ where: { businessId: tenant.businessId } });
      const runs = await Promise.all(Array.from({ length: 6 }, () => evaluateAlerts(tenant.businessId, NOW)));
      const open = await db.alert.findMany({ where: { businessId: tenant.businessId, resolvedAt: null }, select: { type: true, entityRef: true } });
      const keys = open.map((alert) => `${alert.type}|${alert.entityRef ?? ""}`);
      expect(new Set(keys).size).toBe(keys.length);
      // Exactly one of the six opened them; the others found them already open.
      expect(runs.reduce((sum, run) => sum + run.changes, 0)).toBe(keys.length);
      expect(keys).toEqual(expect.arrayContaining(["payment_success_min_pct|", "rto_rate_max_pct|", "mer_min|"]));
    }, 300_000);

    it("more checks at once than the database has connections still finish, and the rest of the app keeps answering meanwhile", async () => {
      // The pool holds 10 connections. Twenty checks that each held one while waiting their turn would leave none to measure with, and
      // every query in the app would hang until the transactions timed out.
      const started = Date.now();
      const checks = Promise.all(Array.from({ length: 20 }, () => evaluateAlerts(tenant.businessId, NOW)));
      // Something else in the app, asked while they run, is answered long before they are all done.
      const answered = await Promise.race([
        db.user.count({ where: { businessId: tenant.businessId } }).then(() => "answered" as const),
        new Promise<"stuck">((resolve) => setTimeout(() => resolve("stuck"), 20_000)),
      ]);
      expect(answered).toBe("answered");
      const runs = await checks;
      expect(runs).toHaveLength(20);
      expect(Date.now() - started).toBeLessThan(150_000);
      // They changed nothing: the alerts were already open as they should be.
      expect(runs.reduce((sum, run) => sum + run.changes, 0)).toBe(0);
      const open = await db.alert.findMany({ where: { businessId: tenant.businessId, resolvedAt: null }, select: { type: true, entityRef: true } });
      const keys = open.map((alert) => `${alert.type}|${alert.entityRef ?? ""}`);
      expect(new Set(keys).size).toBe(keys.length);
    }, 300_000);

    it("a check that fails doesn't hold up the checks behind it", async () => {
      const results = await Promise.allSettled([evaluateAlerts("no-such-business", NOW), evaluateAlerts(tenant.businessId, NOW), evaluateAlerts("no-such-business", NOW), evaluateAlerts(tenant.businessId, NOW)]);
      expect(results.map((result) => result.status)).toEqual(["rejected", "fulfilled", "rejected", "fulfilled"]);
    }, 300_000);

    it("the database itself refuses a second open alert for the same thing", async () => {
      const [existing] = await db.alert.findMany({ where: { businessId: tenant.businessId, resolvedAt: null, type: "rto_rate_max_pct" } });
      await expect(db.alert.create({ data: { businessId: tenant.businessId, type: "rto_rate_max_pct", severity: "warning", message: "duplicate", entityRef: existing.entityRef } })).rejects.toThrow();
    });

    it("the worker's timer checks every business that has a threshold, and no other", async () => {
      const checked = await refreshAllAlerts();
      expect(checked).toBeGreaterThanOrEqual(1);
      expect(await db.businessRule.count({ where: { businessId: other.businessId } })).toBe(0);
      expect(await db.alert.count({ where: { businessId: other.businessId } })).toBe(0);
    }, 300_000);
  });
});
