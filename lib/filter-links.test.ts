import { describe, expect, it } from "vitest";
import { hrefWithFilters } from "./filter-links";

describe("hrefWithFilters", () => {
  it("carries only the filter params onto a link", () => {
    const params = new URLSearchParams("range=last_month&compare=previous_month&unrelated=1");
    expect(hrefWithFilters("/revenue", params)).toBe("/revenue?range=last_month&compare=previous_month");
  });

  it("carries a custom range", () => {
    const params = new URLSearchParams("range=custom&from=2026-09-01&to=2026-09-30");
    expect(hrefWithFilters("/orders", params)).toBe("/orders?range=custom&from=2026-09-01&to=2026-09-30");
  });

  it("leaves the link bare when no filters are active", () => {
    expect(hrefWithFilters("/revenue", new URLSearchParams())).toBe("/revenue");
    expect(hrefWithFilters("/revenue", new URLSearchParams("unrelated=1"))).toBe("/revenue");
  });

  it("doesn't add filters to screens they don't apply to", () => {
    const params = new URLSearchParams("range=last_month");
    expect(hrefWithFilters("/settings", params)).toBe("/settings");
    expect(hrefWithFilters("/data/import-center", params)).toBe("/data/import-center");
  });
});
