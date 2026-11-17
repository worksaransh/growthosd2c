import { formatInr } from "@/lib/format";
import type { Compared, PlanLine } from "@/lib/metrics/plan-vs-actual";
import { monthTitle } from "./MonthlyPnlTable";

const show = (value: number | null, unit: PlanLine["unit"]): string => {
  if (value === null) return "—";
  return unit === "money" ? formatInr(value) : unit === "percent" ? `${value}%` : value.toLocaleString("en-IN");
};

/** For a figure that is better higher (orders, sales) green when above plan; for marketing's share of revenue, lower is better. */
function tone(entry: Compared, lowerIsBetter: boolean): string {
  if (entry.difference === null || entry.difference === 0) return "";
  const good = lowerIsBetter ? entry.difference < 0 : entry.difference > 0;
  return good ? "text-good-ink" : "text-critical";
}

export function PlanTable({ months, lines }: { months: string[]; lines: PlanLine[] }) {
  return (
    <section aria-labelledby="plan-title" className="flex flex-col gap-2">
      <h2 id="plan-title" className="text-xs font-medium uppercase tracking-wide text-muted">
        Plan against actual
      </h2>
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[640px] border-collapse text-sm tabular-nums">
          <caption className="sr-only">The monthly plan against the real figures, with the difference</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="px-3 py-2 font-medium">
                Line
              </th>
              <th scope="col" className="px-3 py-2 font-medium" />
              {months.map((month) => (
                <th key={month} scope="col" className="px-3 py-2 text-right font-medium">
                  {monthTitle(month)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) =>
              (["plan", "actual", "difference"] as const).map((part) => (
                <tr key={`${line.key}-${part}`} className={`${part === "difference" ? "border-b border-line" : ""} ${part === "plan" ? "text-ink-2" : ""}`}>
                  <th scope="row" className="px-3 py-1.5 text-left font-medium">
                    {part === "plan" ? line.label : ""}
                  </th>
                  <td className="px-3 py-1.5 text-xs text-muted">{part === "plan" ? "Plan" : part === "actual" ? "Actual" : "Difference"}</td>
                  {line.months.map((entry, index) => (
                    <td key={months[index]} className={`px-3 py-1.5 text-right ${part === "difference" ? tone(entry, line.key === "marketing") : ""} ${part === "difference" ? "font-medium" : ""}`}>
                      {part === "difference" ? (
                        entry.difference === null ? (
                          "—"
                        ) : (
                          <>
                            {entry.difference > 0 ? "+" : ""}
                            {show(entry.difference, line.unit === "percent" ? "percent" : line.unit)}
                            {entry.percent !== null && line.unit !== "percent" && <span className="ml-1 text-xs">({entry.percent > 0 ? "+" : ""}{entry.percent}%)</span>}
                          </>
                        )
                      ) : (
                        show(entry[part], line.unit)
                      )}
                    </td>
                  ))}
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-2">
        The plan is what you typed on Monthly plan, never an actual. Gross order value compares orders × planned average order value with gross product sales ex-GST. Marketing is compared only for
        months whose marketing costs are known. Difference is actual minus plan; for marketing, lower is better.
      </p>
    </section>
  );
}
