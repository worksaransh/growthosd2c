import { describe, expect, it } from "vitest";
import { CAMPAIGN_DEF, ORDERS_DEF, SHOPIFY_HEADERS, SHOPIFY_ROWS } from "@/tests/fixtures/definitions";
import { inferColumns } from "./infer";
import { defaultDateOrders, missingRequired, nameScore, reconcileMapping, rejectsHeader, suggestMapping, typeCompatible } from "./mapping";
import type { ColumnProfile, ImportDefinition } from "./types";

const shopifyColumns = inferColumns(SHOPIFY_HEADERS, SHOPIFY_ROWS);

describe("nameScore", () => {
  it("scores exact, contained and shortened names", () => {
    expect(nameScore("Lineitem sku", "Lineitem SKU")).toBe(1);
    expect(nameScore("sku", "Lineitem sku")).toBe(0.8); // the header says more than the alias
    expect(nameScore("lineitem sku", "sku")).toBe(0.7); // the header is a shortened alias
    expect(nameScore("created at", "created date")).toBe(0); // one shared word of three isn't enough
    expect(nameScore("", "anything")).toBe(0);
  });

  it("ignores case and punctuation", () => {
    expect(nameScore("amount spent inr", "Amount spent (INR)")).toBe(1);
  });
});

describe("typeCompatible", () => {
  it("lets text fields take anything and ties dates to date-like columns", () => {
    expect(typeCompatible("string", "integer")).toBe(true);
    expect(typeCompatible("date", "string")).toBe(false);
    expect(typeCompatible("datetime", "date")).toBe(true);
    expect(typeCompatible("currency", "integer")).toBe(true);
    expect(typeCompatible("integer", "decimal")).toBe(false);
    expect(typeCompatible("integer", "empty")).toBe(true);
  });
});

describe("suggestMapping", () => {
  it("maps Shopify-style headers to the right fields", () => {
    const { map } = suggestMapping(ORDERS_DEF, shopifyColumns);
    expect(map).toEqual({
      order_id: "Name",
      created_at: "Created at",
      sku: "Lineitem sku",
      quantity: "Lineitem quantity",
      unit_price: "Lineitem price",
      total: "Total",
      financial_status: "Financial Status",
      paid: null,
    });
  });

  it("reports a confidence for each match", () => {
    const { matches } = suggestMapping(ORDERS_DEF, shopifyColumns);
    expect(matches.find((m) => m.field === "total")).toMatchObject({ header: "Total", confidence: "high" });
  });

  it("does not hand a date field to a text column just because it is called Date", () => {
    const columns = inferColumns(
      ["Date", "Created at", "Quantity"],
      [
        ["soon", "2026-09-01", "1"],
        ["later", "2026-09-02", "2"],
      ],
    );
    const { map } = suggestMapping(ORDERS_DEF, columns);
    expect(map.created_at).toBe("Created at");
  });

  it("uses each column for at most one field", () => {
    const columns = inferColumns(["Total"], [["10"], ["20"]]);
    const { map } = suggestMapping(ORDERS_DEF, columns);
    expect(Object.values(map).filter((header) => header === "Total")).toHaveLength(1);
  });

  it("maps Meta-style headers, including the unit in brackets", () => {
    const columns = inferColumns(
      ["Day", "Campaign name", "Amount spent (INR)", "Impressions", "Link clicks"],
      [["2026-09-01", "Summer", "1200.50", "10000", "340"]],
    );
    expect(suggestMapping(CAMPAIGN_DEF, columns).map).toEqual({
      day: "Day",
      campaign_name: "Campaign name",
      amount_spent: "Amount spent (INR)",
      impressions: "Impressions",
      clicks: "Link clicks",
    });
  });

  it("leaves fields unmapped when nothing fits", () => {
    const columns = inferColumns(["Foo", "Bar"], [["x", "y"]]);
    const { map, matches } = suggestMapping(ORDERS_DEF, columns);
    expect(Object.values(map).every((header) => header === null)).toBe(true);
    expect(matches).toEqual([]);
  });
});

describe("reconcileMapping", () => {
  it("keeps a saved mapping where its columns still exist and fills the rest", () => {
    const saved = { order_id: "Email", sku: "Gone column", quantity: "Lineitem quantity" };
    const map = reconcileMapping(ORDERS_DEF, shopifyColumns, saved);
    expect(map.order_id).toBe("Email"); // the saved choice wins, even over the better suggestion
    expect(map.quantity).toBe("Lineitem quantity");
    expect(map.sku).toBe("Lineitem sku"); // saved column vanished, so it falls back to a suggestion
    expect(map.created_at).toBe("Created at");
  });

  it("doesn't map one column to two fields", () => {
    const map = reconcileMapping(ORDERS_DEF, shopifyColumns, { order_id: "Name", sku: "Name" });
    expect(map.order_id).toBe("Name");
    expect(map.sku).toBe("Lineitem sku");
  });

  it("is plain suggestion when nothing was saved", () => {
    expect(reconcileMapping(ORDERS_DEF, shopifyColumns, null)).toEqual(suggestMapping(ORDERS_DEF, shopifyColumns).map);
  });
});

describe("missingRequired and defaultDateOrders", () => {
  it("lists required fields with no column", () => {
    const map = { ...suggestMapping(ORDERS_DEF, shopifyColumns).map, quantity: null };
    expect(missingRequired(ORDERS_DEF, map).map((field) => field.key)).toEqual(["quantity"]);
  });

  it("starts each date field with the order its column looks like", () => {
    const columns = inferColumns(["Day"], [["13/09/2026"], ["01/09/2026"]]);
    expect(defaultDateOrders(CAMPAIGN_DEF, { day: "Day" }, columns)).toEqual({ day: "DMY" });
    const us = inferColumns(["Day"], [["09/13/2026"], ["09/01/2026"]]);
    expect(defaultDateOrders(CAMPAIGN_DEF, { day: "Day" }, us)).toEqual({ day: "MDY" });
  });
});

describe("a header a field rules out", () => {
  const def = {
    source: "prozo",
    reportType: "shipments",
    label: "Test",
    fields: [
      { key: "state", label: "Delivery state", type: "string", aliases: ["state", "delivery state"], notHeaders: ["pickup", "warehouse"] },
      { key: "attempts", label: "Failed attempts", type: "integer", aliases: ["attempts"], notHeaders: ["total"] },
    ],
  } as unknown as ImportDefinition;
  const column = (header: string, index: number) => ({ header, index, type: "text", blanks: 0, samples: [] }) as unknown as ColumnProfile;

  it("is never suggested, but another column that fits still is", () => {
    expect(suggestMapping(def, [column("Pickup State", 0)]).map.state).toBeNull();
    expect(suggestMapping(def, [column("Pickup State", 0), column("Delivery State", 1)]).map.state).toBe("Delivery State");
    expect(suggestMapping(def, [column("Total Attempts", 0)]).map.attempts).toBeNull();
  });

  it("is dropped from a saved mapping, so an old mapping can't keep reading it", () => {
    const columns = [column("Pickup State", 0), column("Total Attempts", 1)];
    const mapped = reconcileMapping(def, columns, { state: "Pickup State", attempts: "Total Attempts" });
    expect(mapped.state).toBeNull();
    expect(mapped.attempts).toBeNull();
    expect(reconcileMapping(def, [column("Pickup State", 0), column("State", 1)], { state: "Pickup State", attempts: null }).state).toBe("State");
  });

  it("matches whole words only", () => {
    expect(rejectsHeader({ notHeaders: ["total"] }, "Total Attempts")).toBe(true);
    expect(rejectsHeader({ notHeaders: ["total"] }, "Subtotal Attempts")).toBe(false);
    expect(rejectsHeader({ notHeaders: ["pickup"] }, "pickup_state")).toBe(true);
    expect(rejectsHeader({}, "Anything")).toBe(false);
  });
});
