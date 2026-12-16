import { describe, expect, it } from "vitest";
import { actionMatches, actionsFor } from "./palette-actions";
import { allModules } from "./nav";

describe("palette actions", () => {
  it("point only at screens that exist", () => {
    const known = new Set(allModules().map((screen) => screen.path));
    for (const action of actionsFor(["admin.users", "manage.costs", "view.alerts", "work.leads", "view.customers", "export.reports"] as never)) {
      if (!action.path.startsWith("/account/")) expect(known.has(action.path), action.path).toBe(true);
    }
  });

  it("offers nothing locked: no permissions leaves only the account actions", () => {
    expect(actionsFor([]).every((action) => action.path.startsWith("/account/"))).toBe(true);
  });

  it("matches on any word of the title, hint or keywords", () => {
    const [cost] = actionsFor(["manage.costs", "view.profitability"] as never).filter((a) => a.id === "cost");
    if (cost) expect(actionMatches(cost, "cogs")).toBe(true);
    expect(actionMatches({ id: "x", title: "Import data", hint: "Upload", path: "/", words: "csv" }, "import csv")).toBe(true);
    expect(actionMatches({ id: "x", title: "Import data", hint: "Upload", path: "/", words: "csv" }, "refund")).toBe(false);
  });
});
