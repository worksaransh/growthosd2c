// The statement as a walk: revenue kept, each cost taking a bite, contribution, each expense, operating profit. Pure, built only from
// the statement's own lines, so the picture can never disagree with the table. A cost with no figure is listed as left out, not drawn as zero.
import type { Statement } from "./profit-statement";

export type WaterfallStep = { key: string; label: string; type: "total" | "cost"; /** Where the bar starts and ends on the money axis. */ from: number; to: number; value: number };
export type Waterfall = { steps: WaterfallStep[]; leftOut: string[]; min: number; max: number };

export function buildWaterfall(statement: Statement): Waterfall {
  const steps: WaterfallStep[] = [];
  const leftOut: string[] = [];
  let level = 0;
  const total = (key: string, label: string, value: number) => {
    steps.push({ key, label, type: "total", from: 0, to: value, value });
    level = value;
  };
  let section: "start" | "variable" | "expenses" = "start";
  for (const line of statement.lines) {
    if (line.key === "kept_revenue" && line.amount !== null) {
      total(line.key, line.label, line.amount);
      section = "variable";
    } else if (line.key === "contribution" && line.amount !== null) {
      total(line.key, line.label, line.amount);
      section = "expenses";
    } else if (line.key === "operating_profit" && line.amount !== null) {
      total(line.key, line.label, line.amount);
    } else if (line.kind === "cost" && section === "variable" && line.key !== "rto_revenue") {
      if (line.amount === null) leftOut.push(line.label);
      else {
        steps.push({ key: line.key, label: line.label, type: "cost", from: level, to: level - line.amount, value: -line.amount });
        level -= line.amount;
      }
    } else if (line.kind === "expense" && section === "expenses") {
      if (line.amount === null) leftOut.push(line.label);
      else {
        steps.push({ key: line.key, label: line.label, type: "cost", from: level, to: level - line.amount, value: -line.amount });
        level -= line.amount;
      }
    }
  }
  const points = steps.flatMap((s) => [s.from, s.to, 0]);
  return { steps, leftOut, min: Math.min(0, ...points), max: Math.max(0, ...points) };
}
