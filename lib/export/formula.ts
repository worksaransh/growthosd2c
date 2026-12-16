// Spreadsheet formulas, in two directions. A column's template (`={gross}-{discounts}`) becomes a real Excel
// formula for the workbook. And a small evaluator runs the same formulas in plain TypeScript, so the totals in a CSV are
// worked out the same way the workbook works them out, and the tests can check every formula in a generated workbook
// against the numbers it should give. It understands what the exports use: numbers, text, cell references,
// + - * / and parentheses, comparisons, IF and SUM.
import type { ExportColumn, ExportSheet } from "./types";

/** 0 -> A, 25 -> Z, 26 -> AA. */
export function columnLetter(index: number): string {
  let letter = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letter = String.fromCharCode(65 + ((n - 1) % 26)) + letter;
  return letter;
}

export function columnIndex(letters: string): number {
  return [...letters].reduce((n, char) => n * 26 + char.charCodeAt(0) - 64, 0) - 1;
}

/** Where things sit in a sheet: a header on row 1, data from row 2, and the totals right under the data. */
export function layoutOf(sheet: ExportSheet) {
  const first = 2;
  const last = first + sheet.rows.length - 1;
  return { headerRow: 1, firstRow: first, lastRow: last, totalsRow: last + 1 };
}

const refOf = (sheet: ExportSheet, key: string, row: number): string => {
  const index = sheet.columns.findIndex((column) => column.key === key);
  if (index === -1) throw new Error(`Formula refers to a column that doesn't exist: ${key}`);
  return `${columnLetter(index)}${row}`;
};

/** The Excel formula for one cell of a derived column (or for its totals cell), as text starting with "=". */
export function formulaFor(sheet: ExportSheet, column: ExportColumn, row: number): string {
  if (!column.formula) throw new Error(`Column ${column.key} has no formula`);
  return column.formula.replace(/\{(\w+)\}/g, (_match, key: string) => refOf(sheet, key, row));
}

/** `=SUM(B2:B91)` for a column's totals cell. */
export function sumFormula(sheet: ExportSheet, column: ExportColumn): string {
  const { firstRow, lastRow } = layoutOf(sheet);
  const index = sheet.columns.indexOf(column);
  return `=SUM(${columnLetter(index)}${firstRow}:${columnLetter(index)}${lastRow})`;
}

// ── Evaluating ─────────────────────────────────────────────────────────────────────────────────

export type Value = number | string | null;

export type Resolver = {
  cell: (ref: string) => Value;
  range: (from: string, to: string) => Value[];
};

type Token = { kind: "num" | "str" | "id" | "op" | "("  | ")" | "," | ":"; text: string };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?)|"((?:[^"]|"")*)"|([A-Za-z_][A-Za-z0-9_$]*)|(<>|>=|<=|[-+*/=<>])|([(),:]))/y;
  let position = 0;
  while (position < source.length) {
    pattern.lastIndex = position;
    const match = pattern.exec(source);
    if (!match) {
      if (source.slice(position).trim() === "") break;
      throw new Error(`Can't read the formula near "${source.slice(position, position + 12)}"`);
    }
    position = pattern.lastIndex;
    if (match[1] !== undefined) tokens.push({ kind: "num", text: match[1] });
    else if (match[2] !== undefined) tokens.push({ kind: "str", text: match[2].replace(/""/g, '"') });
    else if (match[3] !== undefined) tokens.push({ kind: "id", text: match[3] });
    else if (match[4] !== undefined) tokens.push({ kind: "op", text: match[4] });
    else tokens.push({ kind: match[5] as Token["kind"], text: match[5] });
  }
  return tokens;
}

/** Evaluates a formula such as `=IF(B2=0,"",C2/B2)`. Division by zero is an error, as in Excel (guard it with IF). */
export function evaluate(formula: string, resolver: Resolver): Value {
  const tokens = tokenize(formula.startsWith("=") ? formula.slice(1) : formula);
  let at = 0;
  const peek = () => tokens[at];
  const take = () => tokens[at++];
  const expect = (kind: Token["kind"]) => {
    const token = take();
    if (!token || token.kind !== kind) throw new Error(`Expected ${kind} in the formula`);
    return token;
  };
  const num = (value: Value): number => {
    if (value === null || value === "") return 0;
    const n = typeof value === "number" ? value : Number(value);
    if (Number.isNaN(n)) throw new Error("Not a number");
    return n;
  };

  const parseComparison = (): Value => {
    const left = parseSum();
    const op = peek();
    if (!op || op.kind !== "op" || !["=", "<>", "<", ">", "<=", ">="].includes(op.text)) return left;
    take();
    const right = parseSum();
    const bothText = typeof left === "string" && typeof right === "string";
    const [a, b] = bothText ? [left, right] : [num(left), num(right)];
    switch (op.text) {
      case "=": return a === b ? 1 : 0;
      case "<>": return a !== b ? 1 : 0;
      case "<": return a < b ? 1 : 0;
      case ">": return a > b ? 1 : 0;
      case "<=": return a <= b ? 1 : 0;
      default: return a >= b ? 1 : 0;
    }
  };

  function parseSum(): Value {
    let value = parseProduct();
    for (let t = peek(); t && t.kind === "op" && (t.text === "+" || t.text === "-"); t = peek()) {
      take();
      const right = parseProduct();
      value = t.text === "+" ? num(value) + num(right) : num(value) - num(right);
    }
    return value;
  }

  function parseProduct(): Value {
    let value = parseUnary();
    for (let t = peek(); t && t.kind === "op" && (t.text === "*" || t.text === "/"); t = peek()) {
      take();
      const right = parseUnary();
      if (t.text === "*") value = num(value) * num(right);
      else {
        if (num(right) === 0) throw new Error("Division by zero");
        value = num(value) / num(right);
      }
    }
    return value;
  }

  function parseUnary(): Value {
    const t = peek();
    if (t && t.kind === "op" && t.text === "-") {
      take();
      return -num(parseUnary());
    }
    return parsePrimary();
  }

  function parsePrimary(): Value {
    const t = take();
    if (!t) throw new Error("The formula ends too soon");
    if (t.kind === "num") return Number(t.text);
    if (t.kind === "str") return t.text;
    if (t.kind === "(") {
      const value = parseComparison();
      expect(")");
      return value;
    }
    if (t.kind !== "id") throw new Error(`Unexpected ${t.text} in the formula`);

    if (peek()?.kind === "(") {
      take();
      const name = t.text.toUpperCase();
      if (name === "SUM") {
        const from = expect("id").text.replace(/\$/g, "");
        expect(":");
        const to = expect("id").text.replace(/\$/g, "");
        expect(")");
        return resolver.range(from, to).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0);
      }
      if (name === "IF") {
        const condition = parseComparison();
        expect(",");
        // Only the branch that is taken is evaluated, so IF(B2=0,"",C2/B2) never divides by zero.
        const truthy = condition !== 0 && condition !== "" && condition !== null;
        const skip = () => {
          let depth = 0;
          while (at < tokens.length) {
            const next = peek();
            if (next.kind === "(") depth++;
            else if (next.kind === ")") {
              if (depth === 0) return;
              depth--;
            } else if (next.kind === "," && depth === 0) return;
            take();
          }
        };
        let result: Value;
        if (truthy) {
          result = parseComparison();
          expect(",");
          skip();
        } else {
          skip();
          expect(",");
          result = parseComparison();
        }
        expect(")");
        return result;
      }
      throw new Error(`The function ${t.text} isn't supported`);
    }
    return resolver.cell(t.text.replace(/\$/g, ""));
  }

  const result = parseComparison();
  if (at < tokens.length) throw new Error(`Unexpected ${peek().text} at the end of the formula`);
  return result;
}

/** Works out a column's value from other columns' values, for a CSV totals row: `{gross}` is replaced by the figure. */
export function evaluateTemplate(template: string, values: Record<string, number | string | null>): Value {
  const filled = template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = values[key];
    return typeof value === "string" ? `"${value.replace(/"/g, '""')}"` : String(value ?? 0);
  });
  return evaluate(filled, { cell: () => null, range: () => [] });
}
