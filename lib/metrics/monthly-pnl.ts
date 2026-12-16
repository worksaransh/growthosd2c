// The month-by-month P&L in the layout the business keeps its own workbook in: revenue ex-GST, cost of goods, logistics, gateway, marketing, fixed costs and the
// net result, one column per month, a Total column and each line as a share of revenue. Pure: it is given each month's Shopify figures, the ad platforms' spend
// and the bills typed in, and says where every number came from.
//
// Honesty rules (docs/metric-definitions.md, "Monthly P&L"):
//   * A cost line with no bill is missing (a dash), never zero. A section total adds only what was entered and says how many lines are in.
//   * Revenue is worked out from Shopify's order totals, which include GST in an Indian store: ex-GST revenue = the amount incl. GST ÷ (1 + the GST rate). That
//     division is a calculation on an assumed rate, so those lines are "Calculated", not "Actual".
//   * Meta and Google spend come from the platform data when no bill is entered for the month, marked as such.
//   * Net result before COGS is shown always; net profit only when the month's product cost is entered. A month missing a whole section says "partial".
import { MONTHLY_SECTIONS, SECTION_TITLE, linesIn, type MonthlySection } from "@/lib/costs/monthly-lines";

/** Where a figure came from. "partial" is a result worked out while a whole section has no bills yet. */
export type Basis = "shopify" | "calculated" | "bill" | "platform" | "partial" | "missing";

export type Cell = { value: number | null; basis: Basis };

export type PnlRow = {
  key: string;
  label: string;
  kind: "section" | "line" | "total" | "memo";
  months: Cell[];
  total: Cell;
  /** The total as a share of total revenue, in percent; null when there is no revenue or no value. */
  share: number | null;
  /** For a total: how many of its lines have a figure, out of how many. */
  covers?: { have: number; of: number };
};

export type MonthSales = {
  netOrders: number;
  /** Items at the price paid, before discounts (GST included). */
  gross: number;
  /** Of the gross, the personalization or engraving lines (GST included): shown as their own revenue line, not as goods sold. */
  personalization: number;
  discounts: number;
  cancellations: number;
  refunds: number;
  shipping: number;
};

export type MonthInput = {
  /** "2026-09". */
  month: string;
  /** Null when no orders cover the month at all. */
  sales: MonthSales | null;
  adSpend: { meta: number | null; google: number | null };
  /** Bills typed in, by line key. */
  bills: ReadonlyMap<string, number>;
};

const r2 = (value: number): number => Math.round(value * 100) / 100;
const cell = (value: number | null, basis: Basis): Cell => (value === null ? { value: null, basis: "missing" } : { value: r2(value), basis });
const MISSING: Cell = { value: null, basis: "missing" };

function sumCells(cells: Cell[]): Cell {
  const known = cells.filter((entry) => entry.value !== null);
  if (known.length === 0) return MISSING;
  const basis: Basis = known.every((entry) => entry.basis === known[0].basis) ? known[0].basis : "calculated";
  return { value: r2(known.reduce((sum, entry) => sum + (entry.value ?? 0), 0)), basis };
}

function totalOf(months: Cell[]): Cell {
  return sumCells(months);
}

export function buildMonthlyPnl(months: readonly MonthInput[], options: { gstRate: number }): PnlRow[] {
  const divisor = 1 + options.gstRate;
  const exGst = (value: number): number => value / divisor;
  const rows: PnlRow[] = [];

  const push = (row: Omit<PnlRow, "total" | "share"> & { total?: Cell }, revenueTotal: number | null) => {
    const total = row.total ?? totalOf(row.months);
    rows.push({ ...row, total, share: total.value !== null && revenueTotal !== null && revenueTotal !== 0 ? r2((total.value / revenueTotal) * 100) : null });
  };

  // ── Revenue ────────────────────────────────────────────────────────────────
  const orders = months.map((m) => cell(m.sales ? m.sales.netOrders : null, "shopify"));
  const gross = months.map((m) => cell(m.sales ? exGst(m.sales.gross - m.sales.personalization) : null, "calculated"));
  const engraving = months.map((m) => cell(m.sales && m.sales.personalization > 0 ? exGst(m.sales.personalization) : null, "calculated"));
  const discounts = months.map((m) => cell(m.sales ? -exGst(m.sales.discounts) : null, "calculated"));
  const cancels = months.map((m) => cell(m.sales ? -exGst(m.sales.cancellations) : null, "calculated"));
  const refunds = months.map((m) => cell(m.sales ? -exGst(m.sales.refunds) : null, "calculated"));
  const delivery = months.map((m) => cell(m.sales ? exGst(m.sales.shipping) : null, "calculated"));
  const revenue = months.map((_, i) => sumCells([gross[i], engraving[i], discounts[i], cancels[i], refunds[i], delivery[i]]));
  const revenueTotal = totalOf(revenue).value;
  const gstMemo = months.map((m, i) => (m.sales ? cell(m.sales.gross - m.sales.discounts - m.sales.cancellations - m.sales.refunds + m.sales.shipping - (revenue[i].value ?? 0), "calculated") : MISSING));

  push({ key: "rev", label: "Revenue", kind: "section", months: months.map(() => MISSING) }, revenueTotal);
  rows[rows.length - 1].total = MISSING;
  push({ key: "orders", label: "Orders (not cancelled)", kind: "line", months: orders }, null);
  push({ key: "gross", label: "Gross product sales (ex-GST)", kind: "line", months: gross }, revenueTotal);
  push({ key: "engraving", label: "Add: engraving and personalization charge (ex-GST)", kind: "line", months: engraving }, revenueTotal);
  push({ key: "discounts", label: "Less: discounts", kind: "line", months: discounts }, revenueTotal);
  push({ key: "cancellations", label: "Less: cancelled orders", kind: "line", months: cancels }, revenueTotal);
  push({ key: "refunds", label: "Less: customer refunds", kind: "line", months: refunds }, revenueTotal);
  push({ key: "delivery", label: "Add: customer-paid delivery and COD fee (ex-GST)", kind: "line", months: delivery }, revenueTotal);
  push({ key: "revenue", label: "Total revenue (ex-GST)", kind: "total", months: revenue }, revenueTotal);
  push({ key: "gst", label: "Memo: GST in the above amounts", kind: "memo", months: gstMemo }, revenueTotal);

  // ── Cost of goods ──────────────────────────────────────────────────────────
  const billOf = (m: MonthInput, key: string): number | null => (m.bills.has(key) ? (m.bills.get(key) as number) : null);
  const cogs = months.map((m) => cell(billOf(m, "cogs"), "bill"));
  const grossProfit = months.map((_, i) => (cogs[i].value !== null && revenue[i].value !== null ? cell((revenue[i].value as number) - (cogs[i].value as number), "calculated") : MISSING));
  push({ key: "cogs_head", label: SECTION_TITLE.cogs, kind: "section", months: months.map(() => MISSING) }, revenueTotal);
  rows[rows.length - 1].total = MISSING;
  push({ key: "cogs", label: "Product cost (COGS)", kind: "line", months: cogs }, revenueTotal);
  push({ key: "gross_profit", label: "Gross profit", kind: "total", months: grossProfit }, revenueTotal);

  // ── Cost sections ──────────────────────────────────────────────────────────
  const sectionTotals = new Map<MonthlySection, Cell[]>();
  for (const section of MONTHLY_SECTIONS) {
    const lines = linesIn(section);
    push({ key: `${section}_head`, label: SECTION_TITLE[section], kind: "section", months: months.map(() => MISSING) }, revenueTotal);
    rows[rows.length - 1].total = MISSING;
    const lineCells: Cell[][] = [];
    for (const line of lines) {
      const cells = months.map((m): Cell => {
        const bill = billOf(m, line.key);
        if (bill !== null) return cell(bill, "bill");
        const spend = line.fromAds ? m.adSpend[line.fromAds] : null;
        return spend !== null ? cell(spend, "platform") : MISSING;
      });
      lineCells.push(cells);
      // A line nobody entered in any month is left out of the table (it would be a row of dashes); the entry screen still offers it.
      if (cells.some((entry) => entry.value !== null)) push({ key: line.key, label: line.label, kind: "line", months: cells }, revenueTotal);
    }
    const totals = months.map((_, i) => sumCells(lineCells.map((cells) => cells[i])));
    sectionTotals.set(section, totals);
    const have = lineCells.filter((cells) => cells.some((entry) => entry.value !== null)).length;
    push({ key: `${section}_total`, label: `Total: ${SECTION_TITLE[section]}`, kind: "total", months: totals, covers: { have, of: lines.length } }, revenueTotal);
  }

  // ── Net result ─────────────────────────────────────────────────────────────
  const net = months.map((_, i): Cell => {
    if (revenue[i].value === null) return MISSING;
    let value = revenue[i].value as number;
    let missingSection = false;
    for (const section of MONTHLY_SECTIONS) {
      const total = sectionTotals.get(section)?.[i];
      if (total?.value === null || total === undefined) missingSection = true;
      else value -= total.value;
    }
    return { value: r2(value), basis: missingSection ? "partial" : "calculated" };
  });
  push({ key: "net_before_cogs", label: "Net result before COGS", kind: "total", months: net }, revenueTotal);
  const profit = months.map((_, i): Cell => (net[i].value !== null && cogs[i].value !== null ? { value: r2((net[i].value as number) - (cogs[i].value as number)), basis: net[i].basis } : MISSING));
  push({ key: "net_profit", label: "Net profit (after COGS)", kind: "total", months: profit }, revenueTotal);
  return rows;
}

/** Which months of a range the table covers, oldest first, as "2026-09". */
export function monthsOfRange(from: string, to: string, max = 12): string[] {
  const out: string[] = [];
  let year = Number(from.slice(0, 4));
  let month = Number(from.slice(5, 7));
  const last = to.slice(0, 7);
  while (`${year}-${String(month).padStart(2, "0")}` <= last) {
    out.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out.slice(-max);
}
