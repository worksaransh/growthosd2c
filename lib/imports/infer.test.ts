import { describe, expect, it } from "vitest";
import { headerFingerprint, normalizeHeader, uniqueHeaders } from "./headers";
import { inferColumn, inferColumns } from "./infer";

describe("headers", () => {
  it("normalizes to lowercase words", () => {
    expect(normalizeHeader("Amount spent (INR)")).toBe("amount spent inr");
    expect(normalizeHeader("  Lineitem  SKU ")).toBe("lineitem sku");
    expect(normalizeHeader("Order_ID#")).toBe("order id");
  });

  it("makes blank and repeated headers distinct", () => {
    expect(uniqueHeaders(["Name", "", "Name", "name", "Qty"])).toEqual(["Name", "Column 2", "Name (2)", "name (3)", "Qty"]);
  });

  it("fingerprints a file's shape regardless of column order or punctuation", () => {
    const a = headerFingerprint(["Order ID", "Created At", "Total"]);
    expect(headerFingerprint(["total", "ORDER-ID", "created at"])).toBe(a);
    expect(headerFingerprint(["Order ID", "Created At", "Total", "Extra"])).not.toBe(a);
  });
});

describe("inferColumn: numbers", () => {
  it("separates integers, decimals and currency", () => {
    expect(inferColumn("Quantity", ["1", "2", "10"]).type).toBe("integer");
    expect(inferColumn("Price", ["10.5", "20", "3.25"]).type).toBe("decimal");
    expect(inferColumn("Price", ["₹1,200", "₹ 450", "₹99"]).type).toBe("currency");
    expect(inferColumn("Rate", ["12.5%", "3%", "0.4%"]).type).toBe("percent");
  });

  it("treats numeric identifiers as ids, never as numbers to sum", () => {
    expect(inferColumn("Order ID", ["1001", "1002", "1003"]).type).toBe("id");
    expect(inferColumn("Pincode", ["110001", "400001", "012345"]).type).toBe("id");
    expect(inferColumn("Phone", ["9876543210", "9123456780"]).type).toBe("id");
    expect(inferColumn("AWB Number", ["123456789", "987654321"]).type).toBe("id");
  });

  it("only looks at the last word of the header for id hints", () => {
    expect(inferColumn("Number of purchases", ["3", "5", "8"]).type).toBe("integer");
    expect(inferColumn("Identity score", ["3", "5", "8"]).type).toBe("integer");
  });

  it("tolerates a stray bad cell", () => {
    const values = [...Array.from({ length: 19 }, (_, i) => String(i + 1)), "n/a"];
    expect(inferColumn("Quantity", values).type).toBe("integer");
  });

  it("falls back to text when too many cells don't fit", () => {
    expect(inferColumn("Notes", ["1", "two", "three", "4"]).type).toBe("string");
  });
});

describe("inferColumn: booleans, text, empties", () => {
  it("recognises true/false words but not 0/1", () => {
    expect(inferColumn("Taxable", ["true", "false", "TRUE"]).type).toBe("boolean");
    expect(inferColumn("Flag", ["yes", "no", "yes"]).type).toBe("boolean");
    expect(inferColumn("Flag", ["0", "1", "1"]).type).toBe("integer");
  });

  it("reports empty and plain text columns", () => {
    expect(inferColumn("Notes", ["", " ", ""]).type).toBe("empty");
    expect(inferColumn("Product title", ["Blue Pen", "Notebook A5", "Eraser"]).type).toBe("string");
  });
});

describe("inferColumn: dates", () => {
  it("recognises ISO dates and date-times", () => {
    expect(inferColumn("Created at", ["2026-09-01", "2026-09-02", "2026-09-03"])).toMatchObject({ type: "date", dateOrder: "YMD" });
    expect(inferColumn("Created at", ["2026-09-01 14:23:45 +0530", "2026-09-02 09:00:00 +0530"])).toMatchObject({
      type: "datetime",
      dateOrder: "YMD",
    });
  });

  it("works out day-first from a value that can't be month-first", () => {
    expect(inferColumn("Date", ["01/09/2026", "13/09/2026", "02/09/2026"])).toMatchObject({ type: "date", dateOrder: "DMY" });
    expect(inferColumn("Date", ["09/01/2026", "09/13/2026", "09/02/2026"])).toMatchObject({ type: "date", dateOrder: "MDY" });
  });

  it("flags dates that could be read either way, assuming day-first", () => {
    expect(inferColumn("Date", ["01/09/2026", "02/09/2026", "03/09/2026"])).toEqual({
      type: "date",
      dateOrder: "DMY",
      dateAmbiguous: true,
    });
  });

  it("reads named-month dates without ambiguity", () => {
    const result = inferColumn("Day", ["1 Sep 2026", "2 Sep 2026", "3 Sep 2026"]);
    expect(result).toMatchObject({ type: "date", dateOrder: "YMD" });
    expect(result.dateAmbiguous).toBeUndefined();
  });
});

describe("inferColumns", () => {
  it("profiles every column with blanks and distinct samples", () => {
    const columns = inferColumns(
      ["Order ID", "Qty", "Note"],
      [
        ["1001", "2", ""],
        ["1002", "1", "gift"],
        ["1003", "2", "gift"],
      ],
    );
    expect(columns.map((c) => c.type)).toEqual(["id", "integer", "string"]);
    expect(columns[1].samples).toEqual(["2", "1"]);
    expect(columns[2].blanks).toBe(1);
    expect(columns[2].samples).toEqual(["gift"]);
    expect(columns[0].index).toBe(0);
  });
});
