import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { exportMoment, numericId, toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes what needs it and reads back the same", () => {
    const rows = [["Pen, blue", 'He said "hi"', "line\nbreak", null, undefined, 0, "007"]];
    const csv = toCsv(["a", "b", "c", "d", "e", "f", "g"], rows);
    expect(parse(csv, { columns: true, skip_empty_lines: true })).toEqual([{ a: "Pen, blue", b: 'He said "hi"', c: "line\nbreak", d: "", e: "", f: "0", g: "007" }]);
  });

  it("writes only the header when there are no rows", () => {
    expect(toCsv(["a", "b"], [])).toBe("a,b\r\n");
  });
});

describe("ids and moments", () => {
  it("takes the number out of a Shopify id", () => {
    expect(numericId("gid://shopify/Order/450789469")).toBe("450789469");
  });

  it("writes a moment the way Shopify's export does, in UTC", () => {
    expect(exportMoment("2026-11-06T11:08:10+05:30")).toBe("2026-11-06 05:38:10 +0000");
    expect(exportMoment(null)).toBe("");
    expect(exportMoment("not a date")).toBe("");
  });
});
