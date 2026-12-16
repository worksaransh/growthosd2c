import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { DataTable } from "@/components/ui/DataTable";
import { CaveatBar } from "@/components/ui/CaveatBar";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { ProfitNotices } from "@/features/profitability/ProfitNotices";
import { ProfitabilityPage } from "@/features/profitability/ProfitabilityPage";
import { AddExpenseDrawer } from "@/features/costs/AddExpenseDrawer";
import { Waterfall } from "@/features/profitability/Waterfall";
import { StatementTable } from "@/features/profitability/StatementTable";
import { expensesInRange } from "@/lib/costs/expenses";
import { dashboardContext } from "@/lib/dashboard/context";
import { MAX_MONTHS, profitByMonth, type MonthStatement } from "@/lib/dashboard/profit-months";
import { can } from "@/lib/access/current-user";
import { comparedWith, formatRange, todayInTimezone } from "@/lib/date-range";
import { formatInr, formatPercent } from "@/lib/format";
import { PROFIT_DEFINITIONS } from "@/lib/metrics/definitions";
import type { Statement } from "@/lib/metrics/profit-statement";
import { buildWaterfall } from "@/lib/metrics/waterfall";

const PATH = "/profitability/pnl";
const dash = "—";
const HERE = new Set(["Revenue kept", "Contribution", "Operating profit", "Data status", "GST"]);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const amount = (statement: Statement, key: string): number | null => statement.lines.find((line) => line.key === key)?.amount ?? null;
const money = (value: number | null): string => (value === null ? dash : formatInr(value));
const monthName = (row: MonthStatement): string => `${MONTHS[Number(row.month.slice(5, 7)) - 1]} ${row.month.slice(0, 4)}${row.partial ? " (part)" : ""}`;
/** Costs that take something off, added up where known. */
const known = (statement: Statement, ...keys: string[]): number | null => {
  const found = keys.map((key) => amount(statement, key)).filter((value): value is number => value !== null);
  return found.length === 0 ? null : found.reduce((sum, value) => sum + value, 0);
};

export default async function PnlPage(props: PageProps<"/profitability/pnl">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, timeZone } = ctx;

  return (
    <ProfitabilityPage
      ctx={ctx}
      path={PATH}
      exportIds={["pnl", "contribution-daily", "product-profitability", "expenses"]}
      render={async (data) => {
        const statement = data.statement.current;
        const expenses = data.expenses.length === 0 ? null : expensesInRange(data.expenses, scope.range);
        const detail = expenses
          ? {
              fixed_expenses: expenses.lines.filter((line) => line.isFixed).map((line) => ({ label: line.category, amount: line.amount })),
              other_expenses: expenses.lines.filter((line) => !line.isFixed).map((line) => ({ label: line.category, amount: line.amount })),
            }
          : undefined;
        const months =
          data.ordersCovered === "none"
            ? []
            : await profitByMonth({ businessId: user.businessId, timeZone, range: scope.range, orders: data.orderCoverage, ads: data.adCoverage, shipmentsImported: data.shipmentsImported, expenses: data.expenses });

        return (
          <>
            <KpiGrid
              compareLabel={comparedWith(filters.compare.preset, scope.compare)}
              items={[data.tiles.operating_profit, data.tiles.contribution, data.tiles.margin, data.tiles.kept_revenue, data.tiles.before_marketing]}
            />

            {(data.expenses.length === 0 || statement.notIncluded.length > 0 || statement.partial.length > 0 || statement.estimated.length > 0 || !data.shipmentsImported) && (
            <CaveatBar headline={data.expenses.length === 0 ? "Operating profit can't be worked out yet, and some costs may be left out" : "Some costs may be left out or estimated"}>
              {data.expenses.length === 0 && (
                <Notice tone="warning" title="Operating profit can't be worked out yet">
                  No expenses are entered in Cost Master. Until rent, salaries and the rest are, this page stops at contribution, and contribution is not profit.
                </Notice>
              )}
              <ProfitNotices statement={statement} shipmentsImported={data.shipmentsImported} of="operating profit" />
            </CaveatBar>
            )}

            {can(user, "manage.costs") && (
              <div className="flex justify-end">
                <AddExpenseDrawer today={todayInTimezone(timeZone)} />
              </div>
            )}
            <Waterfall data={buildWaterfall(statement)} title={`Where the money goes, ${formatRange(scope.range)}`} />

            <section aria-labelledby="pnl-title" className="flex flex-col gap-3">
              <div>
                <h2 id="pnl-title" className="text-base font-semibold">
                  Profit and loss, {formatRange(scope.range)}
                </h2>
                <p className="text-sm text-ink-2">Revenue to operating profit, line by line, each marked Actual, Calculated, Estimated, Partial or Missing. Operating profit is before tax, interest and depreciation.</p>
              </div>
              <StatementTable
                caption="Profit and loss"
                statement={statement}
                compare={{ statement: data.statement.previous, label: formatRange(scope.compare) }}
                detail={detail}
                query={ctx.query}
              />
              <p className="text-xs text-muted">The comparison is shown only when both periods are whole: nothing missing or partly known in either. Rounded to the rupee here; the exports carry the paise.</p>
            </section>

            {months.length > 1 && (
              <section aria-labelledby="months-title" className="flex flex-col gap-3">
                <div>
                  <h2 id="months-title" className="text-base font-semibold">
                    Month by month
                  </h2>
                  <p className="text-sm text-ink-2">
                    Each month on its own days, so the months add up to the period above. A month the range only partly covers says so.
                    {months.length >= MAX_MONTHS ? ` Only the latest ${MAX_MONTHS} months are shown.` : ""}
                  </p>
                </div>
                <DataTable
                  caption="Profit and loss by month"
                  rows={months}
                  rowKey={(row) => row.month}
                  columns={[
                    { key: "month", header: "Month", render: (row) => <span className="font-medium">{monthName(row)}</span> },
                    { key: "revenue", header: "Revenue kept", align: "right", render: (row) => money(amount(row.statement, "kept_revenue")) },
                    { key: "cogs", header: "Product cost", align: "right", hideOnNarrow: true, render: (row) => money(amount(row.statement, "cogs")) },
                    { key: "delivery", header: "Shipping and returns", align: "right", hideOnNarrow: true, render: (row) => money(known(row.statement, "shipping", "rto_cost")) },
                    { key: "marketing", header: "Marketing", align: "right", hideOnNarrow: true, render: (row) => money(amount(row.statement, "marketing")) },
                    { key: "contribution", header: "Contribution", align: "right", render: (row) => money(amount(row.statement, "contribution")) },
                    { key: "margin", header: "Margin", align: "right", hideOnNarrow: true, render: (row) => (row.statement.margin === null ? dash : formatPercent(row.statement.margin, 1)) },
                    { key: "expenses", header: "Expenses", align: "right", hideOnNarrow: true, render: (row) => money(known(row.statement, "fixed_expenses", "other_expenses")) },
                    { key: "profit", header: "Operating profit", align: "right", render: (row) => <span className="font-medium">{money(row.statement.operatingProfit)}</span> },
                    { key: "trust", header: "Trust", render: (row) => <DataStatusBadge status={row.statement.operatingProfit === null ? row.statement.status : row.statement.profitStatus} /> },
                  ]}
                />
              </section>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {PROFIT_DEFINITIONS.filter(([term]) => HERE.has(term)).map(([term, definition]) => (
                  <div key={term} className="contents">
                    <dt className="font-medium">{term}</dt>
                    <dd className="text-ink-2">{definition}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        );
      }}
    />
  );
}
