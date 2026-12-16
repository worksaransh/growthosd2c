import { describe, expect, it } from "vitest";
import { describeAudit } from "@/lib/access/audit-text";
import { ALL_PERMISSIONS, resolvePermissions } from "@/lib/access/permissions";
import { EXPORTS, isPeriodless, type ExportId } from "@/lib/export/catalog";
import { findModule } from "@/lib/nav";
import { uniqueSheetName } from "./build";
import { PART_SOURCES, REPORTS, isReportId, partsFor, reportById, reportsFor, sourcesOf } from "./catalog";

const granted = (...roles: string[]) => resolvePermissions(roles);

describe("the catalog of reports", () => {
  it("has one report per id, each made of exports that exist, with no sheet twice", () => {
    expect(new Set(REPORTS.map((report) => report.id)).size).toBe(REPORTS.length);
    for (const report of REPORTS) {
      expect(report.parts.length, report.id).toBeGreaterThan(0);
      expect(new Set(report.parts).size, report.id).toBe(report.parts.length);
      for (const part of report.parts) expect(EXPORTS[part], `${report.id} -> ${part}`).toBeDefined();
    }
  });

  it("is made of summaries, never a list of every order, customer, parcel or payment, and never the cost setup", () => {
    const rowLevel: ExportId[] = ["orders", "customers", "products", "shipments", "payment-transactions", "activity-log"];
    const setup: ExportId[] = ["product-costs", "cost-periods", "expenses"];
    for (const report of REPORTS) {
      for (const part of report.parts) {
        expect(rowLevel.includes(part), `${report.id} holds ${part}`).toBe(false);
        expect(setup.includes(part), `${report.id} holds ${part}`).toBe(false);
        // A sheet about the period has a period; the stock sheets describe the latest count and have none.
        if (isPeriodless(part)) expect(part.startsWith("stock") || part === "sku-analysis", `${report.id} holds ${part}`).toBe(true);
      }
    }
  });

  it("knows which kind of file every sheet stands on", () => {
    for (const report of REPORTS) for (const part of report.parts) expect(PART_SOURCES[part], `${part}`).toBeDefined();
    expect(sourcesOf(["revenue-daily", "ad-spend-daily"])).toEqual(["orders", "ads"]);
    expect(sourcesOf(["pnl"])).toEqual(["orders", "ads", "shipments"]);
    expect(sourcesOf(["payment-modes"])).toEqual(["payments"]);
    // Sales pace is measured over the latest 30 days the orders cover, not the dates chosen, so it is its own kind and not "orders".
    expect(sourcesOf(["sku-analysis"])).toEqual(["stock", "pace"]);
    expect(sourcesOf(["stock-levels"])).toEqual(["stock"]);
    expect(sourcesOf(["stock-levels", "sku-analysis", "stock-forecast"])).toEqual(["stock", "pace"]);
    expect(sourcesOf(["revenue-daily", "stock-forecast"])).toEqual(["orders", "stock", "pace"]);
    expect(sourcesOf([])).toEqual([]);
  });

  it("looks reports up by id", () => {
    expect(isReportId("daily")).toBe(true);
    expect(isReportId("nope")).toBe(false);
    expect(reportById("shipping")?.title).toBe("Shipping and RTO report");
    expect(reportById("nope")).toBeUndefined();
  });

  it("lives at a screen that exists, for people who hold Reports", () => {
    expect(findModule("/reports")?.title).toBe("Reports");
  });
});

describe("what a report holds for a role", () => {
  it("gives an Owner every sheet", () => {
    const all = new Set(ALL_PERMISSIONS);
    for (const report of REPORTS) expect(partsFor(report, all)).toEqual({ included: [...report.parts], leftOut: [] });
  });

  it("leaves out the sheets a role can't see, and says which", () => {
    const daily = reportById("daily")!;
    // Finance sees revenue and margins, not ad spend.
    expect(partsFor(daily, granted("Finance"))).toEqual({ included: ["revenue-daily", "contribution-daily"], leftOut: ["ad-spend-daily"] });
    // Marketing sees revenue and ad spend, not margins.
    expect(partsFor(daily, granted("Marketing"))).toEqual({ included: ["revenue-daily", "ad-spend-daily"], leftOut: ["contribution-daily"] });
  });

  it("lists only the reports a person holds Reports for and has at least one sheet of", () => {
    const ids = (...roles: string[]) => reportsFor(granted(...roles)).map((entry) => entry.report.id);
    expect(ids("Owner")).toEqual(REPORTS.map((report) => report.id));
    expect(ids("Analyst")).toEqual(REPORTS.map((report) => report.id));
    expect(ids("Marketing")).toEqual(["daily", "marketing", "products"]);
    expect(ids("Finance")).toEqual(["daily", "products", "payments", "finance", "monthly-pnl", "trust"]);
    // No Reports, no reports, however much else the role can see.
    expect(ids("Operations")).toEqual([]);
    expect(ids("Warehouse")).toEqual([]);
    expect(ids()).toEqual([]);
  });

  it("never offers a report with nothing in it for the person", () => {
    // Reports, but none of the dashboards behind any sheet.
    const onlyReports = new Set(["view.reports" as const]);
    expect(reportsFor(onlyReports)).toEqual([]);
  });
});

describe("sheet names", () => {
  it("keeps to Excel's 31 characters and never repeats a name, whatever the case", () => {
    const used = new Set<string>();
    expect(uniqueSheetName("Daily revenue", used)).toBe("Daily revenue");
    expect(uniqueSheetName("daily revenue", used)).toBe("daily revenue (2)");
    expect(uniqueSheetName("Daily revenue", used)).toBe("Daily revenue (3)");
    const long = uniqueSheetName("A very long sheet name that goes well past thirty-one characters", used);
    expect(long.length).toBeLessThanOrEqual(31);
    const again = uniqueSheetName("A very long sheet name that goes well past thirty-one characters", used);
    expect(again.length).toBeLessThanOrEqual(31);
    expect(again).not.toBe(long);
    expect(uniqueSheetName("Revenue: [2026]/Q1?", used)).toBe("Revenue 2026 Q1");
    expect(uniqueSheetName("   ", used)).toBe("Sheet");
  });
});

describe("the wording of a report download", () => {
  it("names the report, the dates and how many sheets", () => {
    expect(describeAudit({ action: "report.downloaded", before: null, after: { title: "Daily business report", from: "2026-10-01", to: "2026-10-31", sheets: 3, sampleData: false } })).toBe(
      "Downloaded the Daily business report for 2026-10-01 to 2026-10-31 (3 sheets)",
    );
    expect(describeAudit({ action: "report.downloaded", before: null, after: { title: "Data trust report", sheets: 1, sampleData: true } })).toBe("Downloaded the Data trust report (1 sheet), including sample data");
    expect(describeAudit({ action: "report.downloaded", before: null, after: null })).toBe("Downloaded the a report");
  });
});
