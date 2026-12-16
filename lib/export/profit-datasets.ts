// The profitability exports: contribution by day, contribution by product, and the profit and loss month by month. They are built from the
// same queries as the screens, so a download is what was on screen. Derived columns (revenue kept, contribution, margin, break-even ROAS)
// carry formulas in the workbook, so it recomputes if someone edits a figure. What was left out, estimated or only partly known is in the
// notes, because a margin that doesn't say what it leaves out is worse than none.
import { expensesInRange } from "@/lib/costs/expenses";
import { listExpenses } from "@/lib/costs/queries";
import { monthlyPnl } from "@/lib/dashboard/monthly-pnl";
import { MAX_MONTHS, profitByMonth } from "@/lib/dashboard/profit-months";
import { DATA_STATUS_LABEL } from "@/lib/data-status";
import { addMonths, startOfMonth } from "@/lib/date-range";
import { instantOf } from "@/lib/imports/date-time";
import { PROFIT_DEFINITIONS } from "@/lib/metrics/definitions";
import { periodCoverage } from "@/lib/metrics/kpis";
import { adChannelCoverage, adSplit, adsByDay, adsSummary } from "@/lib/metrics/marketing";
import { buildStatement, type Statement } from "@/lib/metrics/profit-statement";
import { EMPTY_PROFIT, profitByDay, profitByProduct, profitSummary, type ProfitSummary } from "@/lib/metrics/profitability";
import { col, notes, type ExportContext } from "./datasets";
import type { ExportId } from "./catalog";
import type { Cell, ExportColumn, ExportDocument } from "./types";

const definitions = (...labels: string[]): [string, string][] => PROFIT_DEFINITIONS.filter(([label]) => labels.includes(label)).map(([label, text]): [string, string] => [label, text]);

/** The statement for the whole period, for the notes: what the figures include, estimate and leave out. */
async function periodStatement(ctx: ExportContext): Promise<{ statement: Statement; profit: ProfitSummary; expensesEntered: boolean }> {
  const covered = periodCoverage(ctx.range, ctx.coverage);
  const [profit, spend, expenses, split] = await Promise.all([
    covered === "none" ? Promise.resolve(EMPTY_PROFIT) : profitSummary(ctx.businessId, ctx.window, ctx.timeZone),
    adsSummary(ctx.businessId, ctx.range),
    listExpenses(ctx.businessId),
    adChannelCoverage(ctx.businessId).then((coverage) => adSplit(ctx.businessId, ctx.range, coverage)),
  ]);
  const statement = buildStatement({
    profit,
    ordersCovered: covered,
    shipmentsImported: ctx.shipmentCoverage !== null,
    ads: { spend: spend.spend, covered: periodCoverage(ctx.range, ctx.adCoverage), split },
    expenses: expenses.length === 0 ? null : expensesInRange(expenses, ctx.range),
  });
  return { statement, profit, expensesEntered: expenses.length > 0 };
}

const list = (names: readonly string[]): string => (names.length === 0 ? "Nothing" : names.join(", "));

/** What the period's figures rest on, as notes a forwarded file carries with it. */
function profitNotes(ctx: ExportContext, id: ExportId, statement: Statement, more: [string, string][]): ExportDocument["notes"] {
  return notes(ctx, id, [
    ["Trust in the contribution", `${DATA_STATUS_LABEL[statement.status]}. Actual: read from a report. Calculated: worked out from those. Estimated: a Cost Master rule stands in where no report has the figure. Partial: known for some orders only. Missing: left out.`],
    ["Costs not included (no figure at all)", list(statement.notIncluded)],
    ["Costs known for some orders only", list(statement.partial)],
    ["Costs estimated from Cost Master rules", list(statement.estimated)],
    ["Orders that came back (RTO)", ctx.shipmentCoverage === null ? "No shipments report is imported, so none could be taken out of revenue." : "Taken out of revenue: their net revenue is shown in its own column."],
    ...more,
  ]);
}

const kept = "={net}-{rtoRevenue}";
const BEFORE = "={kept}-{cogs}-{handling}-{shipping}-{rtoCost}-{fees}";
const MARGIN = '=IF({kept}=0,"",{contribution}/{kept})';

// ── By day ─────────────────────────────────────────────────────────────────────────────────────

async function contributionDaily(ctx: ExportContext): Promise<ExportDocument> {
  const covered = periodCoverage(ctx.range, ctx.coverage);
  const [days, ads, metaDays, googleDays, { statement }] = await Promise.all([
    covered === "none" ? Promise.resolve([]) : profitByDay(ctx.businessId, ctx.window, ctx.range, ctx.timeZone),
    adsByDay(ctx.businessId, ctx.range),
    adsByDay(ctx.businessId, ctx.range, ["meta"]),
    adsByDay(ctx.businessId, ctx.range, ["google"]),
    periodStatement(ctx),
  ]);
  const spend = new Map(ads.map((day) => [day.day, day.spend]));
  // A channel with no figures imported for the period is left blank (Missing), not filled with zeros.
  const metaKnown = statement.lines.find((line) => line.key === "marketing_meta")?.amount !== null;
  const googleKnown = statement.lines.find((line) => line.key === "marketing_google")?.amount !== null;
  const metaSpend = new Map(metaDays.map((day) => [day.day, day.spend]));
  const googleSpend = new Map(googleDays.map((day) => [day.day, day.spend]));
  const columns: ExportColumn[] = [
    col("day", "Date", "date"),
    col("orders", "Orders that stood", "integer", { total: "sum" }),
    col("rto", "Came back (RTO)", "integer", { total: "sum" }),
    col("net", "Net revenue (₹)", "money", { total: "sum" }),
    col("rtoRevenue", "Taken out: orders that came back (₹)", "money", { total: "sum" }),
    col("kept", "Revenue kept (₹)", "money", { formula: kept, total: "formula" }),
    col("cogs", "Product cost (₹)", "money", { total: "sum" }),
    col("handling", "Packaging, warehouse and other (₹)", "money", { total: "sum" }),
    col("shipping", "Shipping (₹)", "money", { total: "sum" }),
    col("rtoCost", "Cost of orders that came back (₹)", "money", { total: "sum" }),
    col("fees", "Payment gateway fees (₹)", "money", { total: "sum" }),
    col("before", "Contribution before marketing (₹)", "money", { formula: BEFORE, total: "formula" }),
    col("marketing", "Marketing spend (₹)", "money", { total: "sum" }),
    col("marketingMeta", "of which Meta Ads (₹)", "money", { total: "sum" }),
    col("marketingGoogle", "of which Google Ads (₹)", "money", { total: "sum" }),
    col("contribution", "Contribution (₹)", "money", { formula: "={before}-{marketing}", total: "formula" }),
    col("margin", "Contribution margin", "percent", { formula: MARGIN, total: "formula" }),
  ];
  const rows = days.map((day): Record<string, Cell> => {
    const keptRevenue = Math.round((day.netRevenue - day.rtoRevenue) * 100) / 100;
    const cogs = day.cogs.actual + day.cogs.estimated;
    const handling = day.packaging.cost + day.warehouse.cost + day.other.cost;
    const shipping = day.shipping.actual + day.shipping.estimated;
    const rtoCost = day.rtoCost.actual + day.rtoCost.estimated;
    const fees = day.paymentFees.actual + day.paymentFees.estimated;
    const before = Math.round((keptRevenue - cogs - handling - shipping - rtoCost - fees) * 100) / 100;
    const marketing = spend.get(day.day) ?? 0;
    const contribution = Math.round((before - marketing) * 100) / 100;
    return {
      day: instantOf({ date: day.day }, ctx.timeZone),
      orders: day.orders,
      rto: day.rtoOrders,
      net: day.netRevenue,
      rtoRevenue: day.rtoRevenue,
      kept: keptRevenue,
      cogs: Math.round(cogs * 100) / 100,
      handling: Math.round(handling * 100) / 100,
      shipping: Math.round(shipping * 100) / 100,
      rtoCost: Math.round(rtoCost * 100) / 100,
      fees: Math.round(fees * 100) / 100,
      before,
      marketing,
      marketingMeta: metaKnown ? (metaSpend.get(day.day) ?? 0) : null,
      marketingGoogle: googleKnown ? (googleSpend.get(day.day) ?? 0) : null,
      contribution,
      margin: keptRevenue === 0 ? null : contribution / keptRevenue,
    };
  });
  return {
    baseName: "contribution-daily",
    timeZone: ctx.timeZone,
    sheets: [{ name: "Contribution by day", totals: true, columns, rows }],
    notes: profitNotes(ctx, "contribution-daily", statement, definitions("Revenue kept", "Product cost (COGS)", "Shipping", "Payment gateway fees", "Marketing spend", "Contribution before marketing", "Contribution", "Contribution margin", "GST")),
  };
}

// ── By product ─────────────────────────────────────────────────────────────────────────────────

async function productProfitability(ctx: ExportContext): Promise<ExportDocument> {
  const covered = periodCoverage(ctx.range, ctx.coverage);
  const [products, { statement }] = await Promise.all([covered === "none" ? Promise.resolve([]) : profitByProduct(ctx.businessId, ctx.window, ctx.timeZone, 100_000), periodStatement(ctx)]);
  const columns: ExportColumn[] = [
    col("sku", "SKU", "text"),
    col("title", "Product", "text", { width: 36 }),
    col("units", "Units kept", "integer", { total: "sum" }),
    col("returned", "Units that came back", "integer", { total: "sum" }),
    col("revenue", "Revenue kept (₹)", "money", { total: "sum" }),
    col("cogs", "Product cost (₹)", "money", { total: "sum" }),
    col("uncosted", "Sales with no product cost (₹)", "money", { total: "sum" }),
    col("handling", "Packaging, warehouse and other (₹)", "money", { total: "sum" }),
    col("shipping", "Shipping (₹)", "money", { total: "sum" }),
    col("rtoCost", "Cost of orders that came back (₹)", "money", { total: "sum" }),
    col("fees", "Payment gateway fees (₹)", "money", { total: "sum" }),
    col("contribution", "Contribution before marketing (₹)", "money", { formula: "={revenue}-{cogs}-{handling}-{shipping}-{rtoCost}-{fees}", total: "formula" }),
    col("margin", "Margin", "percent", { formula: '=IF({revenue}=0,"",{contribution}/{revenue})', total: "formula" }),
    col("roas", "Break-even ROAS", "ratio", { formula: '=IF({contribution}<=0,"",{revenue}/{contribution})', total: "formula" }),
  ];
  const rows = products.map((row): Record<string, Cell> => {
    // Worked out from the figures as written, so the workbook's formula and the row agree to the paisa.
    const cogs = Math.round((row.cogs + row.cogsEstimated) * 100) / 100;
    const contribution = Math.round((row.revenue - cogs - row.packaging - row.shipping - row.rtoCost - row.paymentFees) * 100) / 100;
    return {
      sku: row.sku ?? "",
      title: row.title ?? row.key,
      units: row.units,
      returned: row.returnedUnits,
      revenue: row.revenue,
      cogs,
      uncosted: row.uncostedValue,
      handling: row.packaging,
      shipping: row.shipping,
      rtoCost: row.rtoCost,
      fees: row.paymentFees,
      contribution,
      margin: row.revenue === 0 ? null : contribution / row.revenue,
      roas: contribution > 0 ? row.revenue / contribution : null,
    };
  });
  return {
    baseName: "product-profitability",
    timeZone: ctx.timeZone,
    sheets: [{ name: "Product profitability", totals: true, columns, rows }],
    notes: profitNotes(ctx, "product-profitability", statement, definitions("Product contribution", "Break-even ROAS", "Product cost (COGS)", "Revenue kept", "Contribution before marketing")),
  };
}

// ── Profit and loss ────────────────────────────────────────────────────────────────────────────

async function pnl(ctx: ExportContext): Promise<ExportDocument> {
  const expenses = await listExpenses(ctx.businessId);
  const [months, { statement }] = await Promise.all([
    periodCoverage(ctx.range, ctx.coverage) === "none"
      ? Promise.resolve([])
      : profitByMonth({ businessId: ctx.businessId, timeZone: ctx.timeZone, range: ctx.range, orders: ctx.coverage, ads: ctx.adCoverage, shipmentsImported: ctx.shipmentCoverage !== null, expenses }),
    periodStatement(ctx),
  ]);
  const hasExpenses = expenses.length > 0;
  // A range of more than MAX_MONTHS months is listed for its latest months only. Say so in the file: the totals row adds up the listed months, not the period.
  let monthsInRange = 0;
  for (let cursor = startOfMonth(ctx.range.from); cursor <= ctx.range.to; cursor = addMonths(cursor, 1)) monthsInRange += 1;
  const trimmed: [string, string][] =
    monthsInRange > MAX_MONTHS
      ? [["Months shown", `This period covers ${monthsInRange} months. Only the latest ${MAX_MONTHS} are listed, and the Total row adds up those ${MAX_MONTHS} months only, not the whole period. The second sheet is worked out for the whole period.`]]
      : [];
  const amount = (s: Statement, key: string): number => s.lines.find((line) => line.key === key)?.amount ?? 0;
  const columns: ExportColumn[] = [
    col("month", "Month", "text"),
    col("days", "Days covered", "text"),
    col("net", "Net revenue (₹)", "money", { total: "sum" }),
    col("rtoRevenue", "Taken out: orders that came back (₹)", "money", { total: "sum" }),
    col("kept", "Revenue kept (₹)", "money", { formula: kept, total: "formula" }),
    col("cogs", "Product cost (₹)", "money", { total: "sum" }),
    col("grossMargin", "Gross margin (₹)", "money", { formula: "={kept}-{cogs}", total: "formula" }),
    col("handling", "Packaging, warehouse and other (₹)", "money", { total: "sum" }),
    col("shipping", "Shipping (₹)", "money", { total: "sum" }),
    col("rtoCost", "Cost of orders that came back (₹)", "money", { total: "sum" }),
    col("fees", "Payment gateway fees (₹)", "money", { total: "sum" }),
    col("before", "Contribution before marketing (₹)", "money", { formula: BEFORE, total: "formula" }),
    col("marketing", "Marketing spend (₹)", "money", { total: "sum" }),
    col("marketingMeta", "of which Meta Ads (₹)", "money", { total: "sum" }),
    col("marketingGoogle", "of which Google Ads (₹)", "money", { total: "sum" }),
    col("contribution", "Contribution (₹)", "money", { formula: "={before}-{marketing}", total: "formula" }),
    col("margin", "Contribution margin", "percent", { formula: MARGIN, total: "formula" }),
    ...(hasExpenses
      ? [
          col("fixed", "Fixed expenses (₹)", "money", { total: "sum" }),
          col("other", "Other expenses (₹)", "money", { total: "sum" }),
          col("profit", "Operating profit (₹)", "money", { formula: "={contribution}-{fixed}-{other}", total: "formula" }),
        ]
      : []),
    col("trust", "Trust", "text"),
  ];
  const round = (value: number) => Math.round(value * 100) / 100;
  const rows = months.map((month): Record<string, Cell> => {
    const s = month.statement;
    const keptRevenue = round(amount(s, "net_revenue") - amount(s, "rto_revenue"));
    const cogs = amount(s, "cogs");
    const handling = round(amount(s, "packaging") + amount(s, "warehouse") + amount(s, "other"));
    const shipping = amount(s, "shipping");
    const rtoCost = amount(s, "rto_cost");
    const fees = amount(s, "payment_fees");
    const before = round(keptRevenue - cogs - handling - shipping - rtoCost - fees);
    const marketing = amount(s, "marketing");
    const contribution = round(before - marketing);
    const fixed = amount(s, "fixed_expenses");
    const other = amount(s, "other_expenses");
    return {
      month: month.month,
      days: month.partial ? `${month.range.from} to ${month.range.to}` : "Whole month",
      net: amount(s, "net_revenue"),
      rtoRevenue: amount(s, "rto_revenue"),
      kept: keptRevenue,
      cogs,
      grossMargin: round(keptRevenue - cogs),
      handling,
      shipping,
      rtoCost,
      fees,
      before,
      marketing,
      marketingMeta: s.lines.find((line) => line.key === "marketing_meta")?.amount ?? null,
      marketingGoogle: s.lines.find((line) => line.key === "marketing_google")?.amount ?? null,
      contribution,
      margin: keptRevenue === 0 ? null : contribution / keptRevenue,
      fixed,
      other,
      profit: round(contribution - fixed - other),
      trust: DATA_STATUS_LABEL[hasExpenses && month.statement.operatingProfit !== null ? month.statement.profitStatus : month.statement.status],
    };
  });

  const lines = statement.lines.map((line): Record<string, Cell> => ({ line: line.label, amount: line.amount, trust: DATA_STATUS_LABEL[line.status], basis: line.basis }));
  return {
    baseName: "pnl",
    timeZone: ctx.timeZone,
    sheets: [
      { name: "Profit and loss by month", totals: true, columns, rows },
      {
        name: "Where each line comes from",
        columns: [col("line", "Line", "text", { width: 36 }), col("amount", "Amount for the whole period (₹)", "money"), col("trust", "Trust", "text"), col("basis", "How it is worked out", "text", { width: 90 })],
        rows: lines,
      },
    ],
    notes: profitNotes(
      ctx,
      "pnl",
      statement,
      [
        ...trimmed,
        ["Operating profit", hasExpenses ? "Contribution less fixed and other expenses (Cost Master); a monthly expense is spread evenly over the days of each month. Before tax, interest and depreciation." : "Not worked out: no expenses are entered in Cost Master, so the profit columns are left out. Contribution is not profit."],
        ...definitions("Revenue kept", "Contribution", "GST"),
      ],
    ),
  };
}

// ── Monthly P&L in the workbook's layout ──────────────────────────────────────────────────────

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

async function monthlyPnlExport(ctx: ExportContext): Promise<ExportDocument> {
  const data = await monthlyPnl(ctx.businessId, ctx.timeZone, ctx.range, ctx.coverage);
  const keyOf = (month: string) => `m${month.replace("-", "_")}`;
  const columns: ExportColumn[] = [
    col("line", "Line item (₹/month)", "text", { width: 56 }),
    ...data.months.map((month) => col(keyOf(month), `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]}-${month.slice(2, 4)}`, "money")),
    col("total", "Total", "money"),
    col("share", "% of revenue", "percent"),
  ];
  // Orders are counts, not rupees: they go in the notes so the money columns stay money.
  const ordersRow = data.rows.find((row) => row.key === "orders");
  const rows = data.rows
    .filter((row) => row.key !== "orders")
    .map((row): Record<string, Cell> => {
      const out: Record<string, Cell> = { line: row.label, total: row.total.value, share: row.share === null ? null : row.share / 100 };
      data.months.forEach((month, index) => {
        out[keyOf(month)] = row.months[index].value;
      });
      return out;
    });
  const basisOf = (row: (typeof data.rows)[number]) => row.months.map((entry) => entry.basis);
  const usesPlatform = data.rows.some((row) => basisOf(row).includes("platform"));
  return {
    baseName: "monthly-pnl",
    timeZone: ctx.timeZone,
    sheets: [{ name: "Monthly P&L", columns, rows }],
    notes: notes(ctx, "monthly-pnl", [
      ["Revenue", "Ex-GST: Shopify's amounts include GST and it is taken out at 18%, so revenue lines are calculated."],
      ["Costs", "The month's bills typed in on Monthly costs, ex-GST. An empty cell means no bill is entered: it is missing, not zero. Section totals add only the lines that have a figure."],
      ...(usesPlatform ? ([["Ad spend", "Where no Meta or Google bill is entered for a month, the platform's own spend for the month is used."]] as [string, string][]) : []),
      ["Net result", "Before COGS always; after COGS only for months where product cost is entered. A month with a whole section of costs missing is partial."],
      ...(ordersRow ? ([["Orders (not cancelled)", data.months.map((month, index) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]}-${month.slice(2, 4)}: ${ordersRow.months[index].value ?? "no data"}`).join(", ")]] as [string, string][]) : []),
    ]),
  };
}

export const PROFIT_BUILDERS: Record<"contribution-daily" | "product-profitability" | "pnl" | "monthly-pnl", (ctx: ExportContext) => Promise<ExportDocument>> = {
  "monthly-pnl": monthlyPnlExport,
  "contribution-daily": contributionDaily,
  "product-profitability": productProfitability,
  pnl,
};
