import { CircleCheck, CircleMinus } from "lucide-react";
import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import type { CostSetup } from "@/lib/costs/queries";
import { COST_TYPES, describeAmount } from "@/lib/costs/types";
import type { DataStatus } from "@/lib/data-status";
import { formatInrPrecise, formatPercent } from "@/lib/format";

type Line = { key: string; label: string; set: boolean; detail: string; note?: string };

/** The monthly total of the fixed overheads in force today, so the checklist can say what the P&L will take off. */
function monthlyFixed(setup: CostSetup): number {
  return setup.expenses
    .filter((expense) => expense.isFixed && expense.recurrence === "monthly" && expense.date <= setup.today && (expense.endDate === null || expense.endDate >= setup.today))
    .reduce((sum, expense) => sum + expense.amount, 0);
}

function lines(setup: CostSetup): Line[] {
  const { coverage } = setup;
  const productStatus: Line = {
    key: "cogs",
    label: "Product cost (COGS)",
    set: coverage.skusSold > 0 && coverage.skusCosted > 0,
    detail:
      coverage.skusSold === 0
        ? "No SKUs have sold yet."
        : `${coverage.skusCosted} of ${coverage.skusSold} SKUs have a cost, covering ${formatPercent(coverage.revenue > 0 ? coverage.costedRevenue / coverage.revenue : 0, 0)} of sales.`,
    note:
      coverage.unskuedLines > 0
        ? `${coverage.unskuedLines} sales lines (${formatInrPrecise(coverage.unskuedRevenue)}) have no SKU in the order data, so they can only be costed by a store-wide product cost below.`
        : undefined,
  };

  const rest = COST_TYPES.filter((type) => type.key !== "cogs").map((type): Line => {
    const current = setup.series.filter((entry) => entry.costType === type.key && entry.current !== null);
    const global = current.find((entry) => entry.scope === "global");
    return {
      key: type.key,
      label: type.label,
      set: current.length > 0,
      detail: global?.current
        ? `${describeAmount(global.current)}${current.length > 1 ? `, and ${current.length - 1} channel-specific` : ""}`
        : current.length > 0
          ? `Set for ${current.length} sales channel${current.length === 1 ? "" : "s"} only`
          : type.use === "estimate"
            ? "Not set. Real figures from imported reports are used where they exist."
            : "Not set. Every margin leaves it out.",
    };
  });

  const fixed = setup.expenses.filter((expense) => expense.isFixed);
  const expenses: Line = {
    key: "expenses",
    label: "Fixed expenses",
    set: setup.expenses.length > 0,
    detail:
      setup.expenses.length === 0
        ? "None entered. The P&L stops at contribution and says operating profit can't be worked out."
        : `${setup.expenses.length} entered${fixed.length > 0 ? `, ${formatInrPrecise(monthlyFixed(setup))} a month of fixed overhead in force today` : ""}.`,
  };
  return [productStatus, ...rest, expenses];
}

function productStatus(setup: CostSetup): DataStatus {
  const { skusSold, skusCosted } = setup.coverage;
  if (skusSold === 0 || skusCosted === 0) return "missing";
  return skusCosted === skusSold ? "calculated" : "partial";
}

/** What the margins will include and what they will leave out, so nobody reads a margin without knowing. */
export function CostChecklist({ setup }: { setup: CostSetup }) {
  return (
    <section aria-labelledby="cost-checklist" className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="cost-checklist" className="text-base font-semibold">
          What every margin includes
        </h2>
        <DataStatusBadge status={productStatus(setup)} />
      </div>
      <p className="mt-1 text-sm text-ink-2">A cost you haven&apos;t set is left out of the margin, never counted as zero without saying so. Each margin screen lists what it included.</p>
      <ul className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
        {lines(setup).map((line) => {
          const Icon = line.set ? CircleCheck : CircleMinus;
          return (
            <li key={line.key} className="flex gap-2 text-sm">
              <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${line.set ? "text-good" : "text-muted"}`} />
              <span className="min-w-0">
                <span className="font-medium">{line.label}</span>
                <span className="sr-only">{line.set ? ": set. " : ": not set. "}</span>
                <span className="block text-ink-2">{line.detail}</span>
                {line.note && <span className="mt-0.5 block text-xs text-ink-2">{line.note}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
