// Test helpers for exports: read an .xlsx back, work out every formula in it, and check the results against what the
// export says its rows and totals are. This is what proves "the formulas work": the workbook is opened the way a
// spreadsheet would, and each derived cell is recalculated from the cells it points at.
import { strFromU8, unzipSync } from "fflate";
import { expect } from "vitest";
import { totalsOf } from "@/lib/export/csv";
import { columnLetter, evaluate, layoutOf, type Resolver, type Value } from "@/lib/export/formula";
import type { ExportDocument } from "@/lib/export/types";

export type ParsedSheet = { name: string; cells: Map<string, { formula?: string; value: Value }> };

export function readWorkbook(buffer: Buffer): ParsedSheet[] {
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

/** A resolver that works a cell out the way a spreadsheet does: a formula is evaluated from the cells it refers to. */
export function workbookResolver(sheet: ParsedSheet): Resolver {
  const cache = new Map<string, Value>();
  const resolver: Resolver = {
    cell: (ref) => {
      if (cache.has(ref)) return cache.get(ref)!;
      const cell = sheet.cells.get(ref);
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
  return resolver;
}

/** Money is rounded to the paise in the rows, and a ratio to two places, so a recalculated cell may differ from it by that much. */
const TOLERANCE = 0.006;

/**
 * Works out every formula in the workbook and checks that each number cell comes out as the row the export holds, and that the
 * totals row comes out as the totals the CSV carries.
 */
export function expectWorkbookToAgree(buffer: Buffer, document: ExportDocument): void {
  const parsed = readWorkbook(buffer);
  document.sheets.forEach((sheet, sheetIndex) => {
    const resolver = workbookResolver(parsed[sheetIndex]);
    const { firstRow, totalsRow } = layoutOf(sheet);
    const numeric = sheet.columns.map((column, index) => ({ column, letter: columnLetter(index) })).filter(({ column }) => !["text", "date", "datetime"].includes(column.kind));

    sheet.rows.forEach((row, index) => {
      for (const { column, letter } of numeric) {
        const got = resolver.cell(`${letter}${firstRow + index}`);
        const want = row[column.key];
        if (want === null || want === undefined) {
          // A blank figure, or a formula that answers with "" (nothing to divide by) when its inputs are blank or zero.
          if (column.formula) expect(got === "" || got === null || Number.isFinite(Number(got))).toBe(true);
          else expect(got === "" || got === null).toBe(true);
        } else {
          expect(Math.abs(Number(got) - (want as number)), `${sheet.name} ${column.label} row ${index + 1}: workbook says ${got}, the export says ${want}`).toBeLessThanOrEqual(TOLERANCE);
        }
      }
    });

    if (sheet.totals) {
      const totals = totalsOf(sheet);
      for (const { column, letter } of numeric) {
        if (!column.total) continue;
        const got = resolver.cell(`${letter}${totalsRow}`);
        const want = totals[column.key];
        if (typeof want === "number") {
          expect(Math.abs(Number(got) - want), `${sheet.name} ${column.label} total: workbook says ${got}, the CSV says ${want}`).toBeLessThanOrEqual(TOLERANCE);
        } else {
          expect(got === "" || got === null, `${sheet.name} ${column.label} total should be blank`).toBe(true);
        }
      }
    }
  });
}
