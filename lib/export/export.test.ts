import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { sheetToCsv, totalsOf } from "./csv";
import { columnIndex, columnLetter, evaluate, evaluateTemplate, formulaFor, layoutOf, type Resolver, type Value } from "./formula";
import type { ExportDocument, ExportSheet } from "./types";
import { documentToXlsx } from "./xlsx";

// ── The evaluator ──────────────────────────────────────────────────────────────────────────────

const none: Resolver = { cell: () => null, range: () => [] };

describe("evaluate", () => {
  it("does arithmetic with the usual precedence", () => {
    expect(evaluate("=1+2*3", none)).toBe(7);
    expect(evaluate("=(1+2)*3", none)).toBe(9);
    expect(evaluate("=10-4-3", none)).toBe(3);
    expect(evaluate("=8/4/2", none)).toBe(1);
    expect(evaluate("=-5+2", none)).toBe(-3);
    expect(evaluate("=2*-3", none)).toBe(-6);
    expect(evaluate("=1.5*4", none)).toBe(6);
  });

  it("reads cells, and sums ranges", () => {
    const cells: Record<string, Value> = { A1: 10, A2: 20, A3: 30, B1: "yes" };
    const resolver: Resolver = {
      cell: (ref) => cells[ref] ?? null,
      range: (from, to) => (from === "A1" && to === "A3" ? [10, 20, 30] : []),
    };
    expect(evaluate("=A1+A2", resolver)).toBe(30);
    expect(evaluate("=SUM(A1:A3)", resolver)).toBe(60);
    expect(evaluate("=SUM(A1:A3)/3", resolver)).toBe(20);
    expect(evaluate('=IF(B1="yes",1,2)', resolver)).toBe(1);
    expect(evaluate('=IF(B1="no",1,2)', resolver)).toBe(2);
  });

  it("evaluates only the branch of IF that is taken, so a guard prevents dividing by zero", () => {
    expect(evaluate('=IF(0=0,"",5/0)', none)).toBe("");
    expect(evaluate("=IF(2>1,10,5/0)", none)).toBe(10);
    expect(evaluate("=IF(1>2,5/0,7)", none)).toBe(7);
    expect(() => evaluate("=5/0", none)).toThrow(/Division by zero/);
  });

  it("refuses what it doesn't understand rather than guessing", () => {
    expect(() => evaluate("=FOO(1)", none)).toThrow();
    expect(() => evaluate("=1+", none)).toThrow();
    expect(() => evaluate("=1 2", none)).toThrow();
  });
});

describe("cell addresses", () => {
  it("number columns the way a spreadsheet does", () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnLetter)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
    expect(["A", "Z", "AA", "AZ", "ZZ", "AAA"].map(columnIndex)).toEqual([0, 25, 26, 51, 701, 702]);
  });
});

// ── A small sheet with derived columns, as the dashboards export ──────────────────────────────

const sheet: ExportSheet = {
  name: "Daily revenue",
  totals: true,
  columns: [
    { key: "day", label: "Date", kind: "date" },
    { key: "orders", label: "Orders", kind: "integer", total: "sum" },
    { key: "cancelled", label: "Cancelled", kind: "integer", total: "sum" },
    { key: "netOrders", label: "Orders that stood", kind: "integer", formula: "={orders}-{cancelled}", total: "formula" },
    { key: "gross", label: "Gross (₹)", kind: "money", total: "sum" },
    { key: "discounts", label: "Discounts (₹)", kind: "money", total: "sum" },
    { key: "net", label: "Net (₹)", kind: "money", formula: "={gross}-{discounts}", total: "formula" },
    { key: "aov", label: "AOV (₹)", kind: "money", formula: '=IF({netOrders}=0,"",{net}/{netOrders})', total: "formula" },
    { key: "discountRate", label: "Discount rate", kind: "percent", formula: '=IF({gross}=0,"",{discounts}/{gross})', total: "formula" },
  ],
  rows: [
    { day: new Date("2026-10-01T00:00:00+05:30"), orders: 10, cancelled: 1, netOrders: 9, gross: 5000, discounts: 500, net: 4500, aov: 500, discountRate: 0.1 },
    { day: new Date("2026-10-02T00:00:00+05:30"), orders: 20, cancelled: 2, netOrders: 18, gross: 12000, discounts: 600, net: 11400, aov: 633.33, discountRate: 0.05 },
    { day: new Date("2026-10-03T00:00:00+05:30"), orders: 0, cancelled: 0, netOrders: 0, gross: 0, discounts: 0, net: 0, aov: null, discountRate: null },
  ],
};
const doc: ExportDocument = { baseName: "daily-revenue", timeZone: "Asia/Kolkata", sheets: [sheet], notes: [["What", "Daily revenue"], ["Net revenue", "Gross less discounts"]] };

describe("formulas for a sheet", () => {
  it("point at the cells of their own row, and at the totals row for the totals", () => {
    const net = sheet.columns.find((column) => column.key === "net")!;
    expect(layoutOf(sheet)).toEqual({ headerRow: 1, firstRow: 2, lastRow: 4, totalsRow: 5 });
    expect(formulaFor(sheet, net, 2)).toBe("=E2-F2");
    expect(formulaFor(sheet, net, 5)).toBe("=E5-F5");
    expect(formulaFor(sheet, sheet.columns.find((column) => column.key === "aov")!, 3)).toBe('=IF(D3=0,"",G3/D3)');
  });

  it("give the totals row figures worked out from the totals, not an average of the rows", () => {
    const totals = totalsOf(sheet);
    expect(totals).toMatchObject({ orders: 30, cancelled: 3, netOrders: 27, gross: 17000, discounts: 1100, net: 15900 });
    expect(totals.aov).toBeCloseTo(15900 / 27, 10);
    expect(totals.discountRate).toBeCloseTo(1100 / 17000, 10);
  });

  it("evaluate a template against plain values", () => {
    expect(evaluateTemplate("={gross}-{discounts}", { gross: 100, discounts: 40 })).toBe(60);
    expect(evaluateTemplate('=IF({n}=0,"",{x}/{n})', { n: 0, x: 5 })).toBe("");
  });
});

describe("the CSV", () => {
  const rows = sheetToCsv(sheet, "Asia/Kolkata").replace(/^﻿/, "").trim().split("\r\n");

  it("starts with a byte-order mark, so Excel reads it as UTF-8", () => {
    expect(sheetToCsv(sheet, "Asia/Kolkata").charCodeAt(0)).toBe(0xfeff);
  });

  it("has the headings, percentages marked as such, dates in India time, money to the paise", () => {
    expect(rows[0]).toBe("Date,Orders,Cancelled,Orders that stood,Gross (₹),Discounts (₹),Net (₹),AOV (₹),Discount rate (%)");
    expect(rows[1]).toBe("2026-10-01,10,1,9,5000.00,500.00,4500.00,500.00,10.00");
    expect(rows[3]).toBe("2026-10-03,0,0,0,0.00,0.00,0.00,,");
  });

  it("ends with a totals row that agrees with the rows above it", () => {
    expect(rows[4]).toBe("Total,30,3,27,17000.00,1100.00,15900.00,588.89,6.47");
  });

  it("carries the notes below the table, so a sample-data or partial-period warning travels with the numbers", () => {
    const withNotes = sheetToCsv(sheet, "Asia/Kolkata", [
      ["Sample data", "2 of the imports behind this are sample data, not real figures."],
      ["Orders imported", "2026-10-01 to 2026-10-31, except 2026-10-10 to 2026-10-12. Nothing is imported for 2026-10-10, so the figures are partial."],
    ])
      .replace(/^﻿/, "")
      .trim()
      .split("\r\n");
    expect(withNotes.slice(0, 5)).toEqual(rows); //                          the table is unchanged
    expect(withNotes.slice(5)).toEqual([
      "",
      "About this export",
      'Sample data,"2 of the imports behind this are sample data, not real figures."',
      'Orders imported,"2026-10-01 to 2026-10-31, except 2026-10-10 to 2026-10-12. Nothing is imported for 2026-10-10, so the figures are partial."',
    ]);
  });

  it("writes no notes block when there are none", () => {
    expect(sheetToCsv(sheet, "Asia/Kolkata", [])).not.toContain("About this export");
  });
});

// ── The workbook: read it back and run every formula ──────────────────────────────────────────

type Parsed = { name: string; cells: Map<string, { formula?: string; value: Value }> };

function readWorkbook(buffer: Buffer): Parsed[] {
  const files = unzipSync(new Uint8Array(buffer));
  const text = (path: string) => strFromU8(files[path]);
  const shared = files["xl/sharedStrings.xml"]
    ? [...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""))
    : [];
  const unescape = (value: string) => value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const names = [...text("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => unescape(m[1]));

  return names.map((name, index) => {
    const xml = text(`xl/worksheets/sheet${index + 1}.xml`);
    const cells = new Map<string, { formula?: string; value: Value }>();
    for (const match of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, ref, attrs, body = ""] = match;
      const formula = /<f[^>]*>([\s\S]*?)<\/f>/.exec(body)?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const inline = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1];
      const type = /t="([^"]*)"/.exec(attrs)?.[1];
      let value: Value = null;
      if (type === "s" && raw !== undefined) value = unescape(shared[Number(raw)] ?? "");
      else if (inline !== undefined) value = unescape(inline);
      else if (raw !== undefined) value = type === "str" ? unescape(raw) : Number(raw);
      cells.set(ref, { formula: formula === undefined ? undefined : unescape(formula), value });
    }
    return { name, cells };
  });
}

describe("the Excel workbook", () => {
  it("has the sheets in order, with formulas where a column is derived", async () => {
    const [data, about] = readWorkbook(await documentToXlsx(doc));
    expect(data.name).toBe("Daily revenue");
    expect(about.name).toBe("About this export");
    expect(data.cells.get("A1")?.value).toBe("Date");
    expect(data.cells.get("D2")?.formula).toBe("B2-C2");
    expect(data.cells.get("G2")?.formula).toBe("E2-F2");
    expect(data.cells.get("H3")?.formula).toBe('IF(D3=0,"",G3/D3)');
    expect(data.cells.get("B2")?.formula).toBeUndefined(); // plain figures stay figures
    expect(data.cells.get("B2")?.value).toBe(10);
    expect(about.cells.get("A2")?.value).toBe("What");
  });

  it("has live formulas on the totals row", async () => {
    const [data] = readWorkbook(await documentToXlsx(doc));
    expect(data.cells.get("A5")?.value).toBe("Total");
    expect(data.cells.get("B5")?.formula).toBe("SUM(B2:B4)");
    expect(data.cells.get("E5")?.formula).toBe("SUM(E2:E4)");
    expect(data.cells.get("G5")?.formula).toBe("E5-F5");
    expect(data.cells.get("H5")?.formula).toBe('IF(D5=0,"",G5/D5)');
  });

  it("gives, when every formula is worked out, exactly the figures in the rows and the totals", async () => {
    const [data] = readWorkbook(await documentToXlsx(doc));
    const cache = new Map<string, Value>();
    const resolver: Resolver = {
      cell: (ref) => {
        if (cache.has(ref)) return cache.get(ref)!;
        const cell = data.cells.get(ref);
        const value = cell?.formula ? evaluate(cell.formula, resolver) : (cell?.value ?? null);
        cache.set(ref, value);
        return value;
      },
      range: (from, to) => {
        const [, fromColumn, fromRow] = /([A-Z]+)(\d+)/.exec(from)!;
        const [, , toRow] = /([A-Z]+)(\d+)/.exec(to)!;
        const out: Value[] = [];
        for (let row = Number(fromRow); row <= Number(toRow); row++) out.push(resolver.cell(`${fromColumn}${row}`));
        return out;
      },
    };

    const keys = sheet.columns.map((column) => column.key);
    sheet.rows.forEach((row, index) => {
      keys.forEach((key, column) => {
        if (key === "day") return;
        const got = resolver.cell(`${columnLetter(column)}${index + 2}`);
        const want = row[key];
        if (want === null) expect(got === "" || got === null).toBe(true);
        else expect(Number(got)).toBeCloseTo(want as number, 1);
      });
    });

    const totals = totalsOf(sheet);
    keys.forEach((key, column) => {
      if (key === "day") return;
      expect(Number(resolver.cell(`${columnLetter(column)}5`))).toBeCloseTo(totals[key] as number, 6);
    });
  });

  it("holds dates as dates in India time, not as text or UTC", async () => {
    const [data] = readWorkbook(await documentToXlsx(doc));
    // 1 Oct 2026 in Excel's day numbering is 46296.
    expect(data.cells.get("A2")?.value).toBe(46296);
    expect(data.cells.get("A3")?.value).toBe(46297);
  });
});
