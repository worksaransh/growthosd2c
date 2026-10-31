import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import writeExcelFile from "write-excel-file/node";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { detectDelimiter, detectEncoding, detectHeaderRow, iterateRows, listSheets, type RowRecord } from "./readers";
import { buildPreview } from "./preview";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "d2c-readers-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function write(name: string, content: string | Buffer): string {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

async function collect(path: string, ext: "csv" | "xlsx" = "csv", sheetName?: string): Promise<RowRecord[]> {
  const rows: RowRecord[] = [];
  for await (const row of iterateRows({ path, ext, sheetName })) rows.push(row);
  return rows;
}

describe("CSV reading", () => {
  it("reads rows with 1-based row numbers", async () => {
    const path = write("plain.csv", "Name,Qty\nPen,2\nBook,1\n");
    expect(await collect(path)).toEqual([
      { rowNumber: 1, cells: ["Name", "Qty"] },
      { rowNumber: 2, cells: ["Pen", "2"] },
      { rowNumber: 3, cells: ["Book", "1"] },
    ]);
  });

  it("handles quoted commas, escaped quotes and newlines inside a cell", async () => {
    const path = write("quoted.csv", 'Note,Qty\n"a, b",1\n"she said ""hi""",2\n"line one\nline two",3\n');
    const rows = await collect(path);
    expect(rows[1].cells).toEqual(["a, b", "1"]);
    expect(rows[2].cells).toEqual(['she said "hi"', "2"]);
    expect(rows[3].cells).toEqual(["line one\nline two", "3"]);
    expect(rows[3].rowNumber).toBe(4);
  });

  it("strips a UTF-8 byte-order mark", async () => {
    const path = write("bom.csv", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("Name,Qty\nPen,2\n")]));
    expect((await collect(path))[0].cells).toEqual(["Name", "Qty"]);
  });

  it("reads semicolon- and tab-delimited files", async () => {
    expect((await collect(write("semi.csv", "Name;Qty\nPen;2\n")))[1].cells).toEqual(["Pen", "2"]);
    expect((await collect(write("tab.csv", "Name\tQty\nPen\t2\n")))[1].cells).toEqual(["Pen", "2"]);
  });

  it("decodes Windows-1252 files instead of garbling accented characters", async () => {
    const path = write("cp1252.csv", Buffer.from([...Buffer.from("Name,City\nCaf"), 0xe9, ...Buffer.from(",Pune\n")]));
    expect((await collect(path))[1].cells).toEqual(["Café", "Pune"]);
  });

  it("decodes UTF-16 'Unicode Text' exports from Excel", async () => {
    const text = "Name\tQty\nPen\t2\n";
    const path = write("utf16.txt", Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]));
    const rows = await collect(path);
    expect(rows[0].cells).toEqual(["Name", "Qty"]);
    expect(rows[1].cells).toEqual(["Pen", "2"]);
  });

  it("tolerates rows with too few or too many cells", async () => {
    const rows = await collect(write("ragged.csv", "A,B,C\n1,2\n1,2,3,4\n"));
    expect(rows[1].cells).toEqual(["1", "2"]);
    expect(rows[2].cells).toEqual(["1", "2", "3", "4"]);
  });
});

describe("delimiter and encoding detection", () => {
  it("ignores delimiters inside quotes and title lines without any", () => {
    expect(detectDelimiter('"a;b";x;y\n1;2;3\n')).toBe(";");
    expect(detectDelimiter("Campaign report\n1 Sep 2026 - 17 Sep 2026\nCampaign,Cost,Clicks\nA,10,5\nB,20,6\n")).toBe(",");
    expect(detectDelimiter("just one column\nanother\n")).toBe(",");
  });

  it("recognises UTF-8, UTF-16 and falls back to Windows-1252", () => {
    expect(detectEncoding(Buffer.from("héllo", "utf8"))).toBe("utf-8");
    expect(detectEncoding(Buffer.from([0xff, 0xfe, 0x41, 0x00]))).toBe("utf-16le");
    expect(detectEncoding(Buffer.from([0x63, 0x61, 0x66, 0xe9]))).toBe("windows-1252");
  });

  it("forgives a character cut off at the end of a truncated sniff block, but not at the end of a whole file", () => {
    const cutInHalf = Buffer.from([...Buffer.from("caf"), 0xc3]); // first byte of a two-byte UTF-8 "é"
    expect(detectEncoding(cutInHalf, true)).toBe("utf-8");
    expect(detectEncoding(cutInHalf, false)).toBe("windows-1252");
  });
});

describe("detectHeaderRow", () => {
  it("is row 0 for an ordinary file", () => {
    expect(detectHeaderRow([["Name", "Qty"], ["Pen", "2"]])).toBe(0);
  });

  it("skips a title and date-range line above the header", () => {
    expect(
      detectHeaderRow([
        ["Campaign report"],
        ["1 September 2026 - 17 September 2026"],
        ["Campaign", "Cost", "Clicks"],
        ["Summer sale", "1,200", "340"],
      ]),
    ).toBe(2);
  });

  it("accepts a header that repeats a column name", () => {
    expect(detectHeaderRow([["Name", "", "Name", ""], ["Pen", "x", "y", ""]])).toBe(0);
  });

  it("won't mistake a row of numbers for the header", () => {
    expect(detectHeaderRow([["1", "2", "3"], ["Name", "Qty", "Price"], ["Pen", "2", "5"]])).toBe(1);
  });

  it("falls back to the first row when nothing looks better", () => {
    expect(detectHeaderRow([["only"], ["x"]])).toBe(0);
    expect(detectHeaderRow([])).toBe(0);
  });
});

describe("buildPreview (CSV)", () => {
  it("profiles columns, counts rows and finds the covered period", async () => {
    const lines = ["Order ID,Created at,Quantity,Total"];
    for (let i = 1; i <= 120; i++) {
      const day = String(((i - 1) % 28) + 1).padStart(2, "0");
      lines.push(`${1000 + i},2026-09-${day},${(i % 3) + 1},"₹${1000 + i}.50"`);
    }
    const preview = await buildPreview({ path: write("orders.csv", lines.join("\n") + "\n"), ext: "csv" }, { timeZone: "Asia/Kolkata" });

    expect(preview.headerRow).toBe(1);
    expect(preview.rowCount).toBe(120);
    expect(preview.rows).toHaveLength(50);
    expect(preview.columns.map((c) => [c.header, c.type])).toEqual([
      ["Order ID", "id"],
      ["Created at", "date"],
      ["Quantity", "integer"],
      ["Total", "currency"],
    ]);
    expect(preview.dateGuess).toEqual({ column: "Created at", from: "2026-09-01", to: "2026-09-28" });
  });

  it("finds a header below a preamble and counts only real data rows", async () => {
    const path = write(
      "google.csv",
      [
        "Campaign report",
        "1 September 2026 - 17 September 2026",
        "Campaign,Cost,Clicks",
        "Summer sale,1200,340",
        ",,",
        "Winter sale,800,210",
        "",
      ].join("\n"),
    );
    const preview = await buildPreview({ path, ext: "csv" }, { timeZone: "Asia/Kolkata" });
    expect(preview.headerRow).toBe(3);
    expect(preview.rowCount).toBe(2);
    expect(preview.columns.map((c) => c.header)).toEqual(["Campaign", "Cost", "Clicks"]);
  });

  it("honours an explicitly chosen header row", async () => {
    const path = write("explicit.csv", "junk,junk\nName,Qty\nPen,2\n");
    const preview = await buildPreview({ path, ext: "csv" }, { timeZone: "Asia/Kolkata", headerRow: 2 });
    expect(preview.headerRow).toBe(2);
    expect(preview.columns.map((c) => c.header)).toEqual(["Name", "Qty"]);
    expect(preview.rowCount).toBe(1);
  });

  it("drops trailing empty header cells and names blank/duplicate headers", async () => {
    const path = write("headers.csv", "Name,,Name,\nPen,x,y,\n");
    const preview = await buildPreview({ path, ext: "csv" }, { timeZone: "Asia/Kolkata" });
    expect(preview.columns.map((c) => c.header)).toEqual(["Name", "Column 2", "Name (2)"]);
  });

  it("rejects an empty file and a header row that isn't there", async () => {
    await expect(buildPreview({ path: write("empty.csv", ""), ext: "csv" }, { timeZone: "UTC" })).rejects.toThrow(/no data/i);
    await expect(buildPreview({ path: write("short.csv", "A,B\n1,2\n"), ext: "csv" }, { timeZone: "UTC", headerRow: 99 })).rejects.toThrow(/isn't in the first/i);
  });
});

describe("XLSX reading", () => {
  it("reads values, converts dates to text, and lists sheets", async () => {
    const path = join(dir, "orders.xlsx");
    await writeExcelFile([
      {
        sheet: "Orders",
        data: [
          ["Order ID", "Created at", "Quantity", "Total", "Paid"],
          [1001, { value: new Date(Date.UTC(2026, 8, 1)), type: Date, format: "yyyy-mm-dd" }, 2, 1200.5, true],
          [1002, { value: new Date(Date.UTC(2026, 8, 2, 14, 30, 0)), type: Date, format: "yyyy-mm-dd hh:mm:ss" }, 1, 99, false],
        ],
      },
      { sheet: "Notes", data: [["Note"], ["hello"]] },
    ]).toFile(path);

    expect(await listSheets(path)).toEqual(["Orders", "Notes"]);

    const rows = await collect(path, "xlsx");
    expect(rows[0].cells).toEqual(["Order ID", "Created at", "Quantity", "Total", "Paid"]);
    expect(rows[1].cells).toEqual(["1001", "2026-09-01", "2", "1200.5", "true"]);
    expect(rows[2].cells).toEqual(["1002", "2026-09-02 14:30:00", "1", "99", "false"]);

    const notes = await collect(path, "xlsx", "Notes");
    expect(notes[1].cells).toEqual(["hello"]);

    const preview = await buildPreview({ path, ext: "xlsx" }, { timeZone: "Asia/Kolkata" });
    expect(preview.sheetNames).toEqual(["Orders", "Notes"]);
    expect(preview.sheetName).toBe("Orders");
    expect(preview.rowCount).toBe(2);
    expect(preview.dateGuess).toEqual({ column: "Created at", from: "2026-09-01", to: "2026-09-02" });
  });
});
