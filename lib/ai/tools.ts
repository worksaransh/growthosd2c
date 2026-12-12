// What the AI assistant may look at: a few read-only functions over ONE brand's figures. The brand and the person's permissions
// come from the server, never from the model, so a question can't reach another brand or a screen the person's role can't open.
import type { PermissionKey } from "@/lib/access/permissions";
import { hasAccess } from "@/lib/access/permissions";
import { isIsoDate, type DateRange } from "@/lib/date-range";
import { abandonedBy, abandonedSummary, completionByChannel } from "@/lib/metrics/abandoned";
import { clarityPageSignals, clarityTrafficByDay } from "@/lib/metrics/clarity";
import { adsByCampaign, adsByChannel } from "@/lib/metrics/marketing";
import { windowOf } from "@/lib/metrics/period";
import { salesByPayment, salesByProduct, salesByState, salesSummary, customerSummary } from "@/lib/metrics/sales";
import { ordersBySource } from "@/lib/metrics/order-sources";
import { trafficByChannel, trafficSummary } from "@/lib/metrics/traffic";

export type AiScope = { businessId: string; timeZone: string; permissions: ReadonlySet<PermissionKey> };

type Input = Record<string, unknown>;
export type AiTool = {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required: string[] };
  /** What a person needs to be allowed to use it. */
  access: PermissionKey;
  run: (scope: AiScope, range: DateRange, input: Input) => Promise<unknown>;
};

const DATES = {
  from: { type: "string", description: "First day, YYYY-MM-DD, in the brand's timezone." },
  to: { type: "string", description: "Last day, YYYY-MM-DD, inclusive." },
};

const round = (n: number) => Math.round(n * 100) / 100;
const MAX_ROWS = 25;

export const TOOLS: AiTool[] = [
  {
    name: "sales_summary",
    description: "Orders, gross and net revenue, discounts, refunds, cancellations, units and COD/prepaid order counts for a date range. Amounts are in rupees.",
    input_schema: { type: "object", properties: DATES, required: ["from", "to"] },
    access: "view.revenue",
    run: async (s, r) => salesSummary(s.businessId, windowOf(r, s.timeZone)),
  },
  {
    name: "sales_breakdown",
    description: "Sales split by product, state or payment method for a date range (top 25 rows).",
    input_schema: { type: "object", properties: { ...DATES, by: { type: "string", enum: ["product", "state", "payment"] } }, required: ["from", "to", "by"] },
    access: "view.revenue",
    run: async (s, r, input) => {
      const w = windowOf(r, s.timeZone);
      if (input.by === "product") {
        if (!hasAccess(s.permissions, "view.products")) return { error: "This person's role can't see product figures." };
        return (await salesByProduct(s.businessId, w, MAX_ROWS)).map((p) => ({ product: p.title ?? p.sku ?? p.key, units: p.units, orders: p.orders, netOfDiscounts: round(p.netOfDiscounts) }));
      }
      if (input.by === "state") return salesByState(s.businessId, w, MAX_ROWS);
      if (input.by === "payment") return salesByPayment(s.businessId, w);
      return { error: "by must be product, state or payment." };
    },
  },
  {
    name: "ad_performance",
    description: "Ad spend, impressions, clicks, platform-reported conversions and conversion value, by channel (Meta, Google) or by campaign (top 25 by spend), for a date range. Conversion figures are what the platform claims, not verified.",
    input_schema: { type: "object", properties: { ...DATES, by: { type: "string", enum: ["channel", "campaign"] } }, required: ["from", "to", "by"] },
    access: "view.marketing",
    run: async (s, r, input) => (input.by === "campaign" ? (await adsByCampaign(s.businessId, r, undefined, MAX_ROWS)) : adsByChannel(s.businessId, r)),
  },
  {
    name: "customer_summary",
    description: "How many distinct customers bought in a date range: new, returning and repeat (two or more orders in all), plus orders whose buyer can't be identified. 'New' only means no earlier order in the imported history.",
    input_schema: { type: "object", properties: DATES, required: ["from", "to"] },
    access: "view.customers",
    run: async (s, r) => customerSummary(s.businessId, windowOf(r, s.timeZone)),
  },
  {
    name: "order_sources",
    description: "Which channel brought orders in, from Shopify's own record of each buyer's visits: orders and order value (paid less refunds, cancelled orders left out) by channel, for a date range. by=first credits the channel of the buyer's first visit, by=last the last visit before buying. Orders Shopify has no journey for are 'Not attributed'; only recent orders (about 60 days) and orders read from Shopify have one.",
    input_schema: { type: "object", properties: { ...DATES, by: { type: "string", enum: ["first", "last"] } }, required: ["from", "to", "by"] },
    access: "view.marketing",
    run: async (s, r, input) => ordersBySource(s.businessId, windowOf(r, s.timeZone), input.by === "last" ? "last" : "first"),
  },
  {
    name: "abandoned_carts",
    description: "Checkouts a buyer started and did not finish (GoKwik's report), for a date range: how many carts and their value, where in checkout buyers left (drop stage), the channels and products they came from, and the share of started checkouts that finished per channel. Carts are not people, and one that ended in an order is not counted. Returns an empty result if GoKwik's report hasn't been read for this brand.",
    input_schema: { type: "object", properties: DATES, required: ["from", "to"] },
    access: "view.marketing",
    run: async (s, r) => {
      const w = windowOf(r, s.timeZone);
      const summary = await abandonedSummary(s.businessId, w);
      if (summary.carts === 0) return { summary, byStage: [], byChannel: [], completionByChannel: [] };
      const [byStage, byChannel, completion] = await Promise.all([abandonedBy(s.businessId, w, "stage"), abandonedBy(s.businessId, w, "channel"), completionByChannel(s.businessId, w)]);
      return { summary, byStage, byChannel, completionByChannel: completion };
    },
  },
  {
    name: "website_traffic",
    description: "Google Analytics 4 website traffic for a date range: totals and by channel (sessions, users summed by day, engaged sessions, purchases, revenue). These are Google's own numbers and will not match Shopify's revenue. Returns null if Google Analytics isn't connected or has nothing for the dates.",
    input_schema: { type: "object", properties: DATES, required: ["from", "to"] },
    access: "view.marketing",
    run: async (s, r) => {
      const summary = await trafficSummary(s.businessId, r);
      return summary === null ? null : { totals: summary, byChannel: (await trafficByChannel(s.businessId, r)).slice(0, MAX_ROWS) };
    },
  },
  {
    name: "site_behavior",
    description: "Microsoft Clarity for a date range: sessions per day, and the pages with the most dead clicks, rage clicks, quick-backs, excessive scroll and errors. Each day is the 24 hours before Clarity was read, in UTC, and history only starts when Clarity was connected. Returns empty lists if Clarity isn't connected.",
    input_schema: { type: "object", properties: DATES, required: ["from", "to"] },
    access: "view.marketing",
    run: async (s, r) => ({
      sessionsByDay: await clarityTrafficByDay(s.businessId, r),
      friction: (await clarityPageSignals(s.businessId, r, ["DeadClickCount", "RageClickCount", "QuickbackClick", "ExcessiveScroll", "ScriptErrorCount", "ErrorClickCount"], 10)).pages,
    }),
  },
];

export function toolsFor(permissions: ReadonlySet<PermissionKey>): AiTool[] {
  return TOOLS.filter((t) => hasAccess(permissions, t.access));
}

/** Runs one tool call the model asked for. A bad or forbidden call comes back as an error the model can read, never as a thrown failure. */
export async function runTool(scope: AiScope, name: string, input: Input): Promise<unknown> {
  const tool = toolsFor(scope.permissions).find((t) => t.name === name);
  if (!tool) return { error: "That tool isn't available to this person." };
  const from = typeof input.from === "string" ? input.from : "";
  const to = typeof input.to === "string" ? input.to : "";
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return { error: "from and to must be valid dates (YYYY-MM-DD), with from not after to." };
  try {
    return await tool.run(scope, { from, to }, input);
  } catch (error) {
    console.error("AI tool failed:", name, error);
    return { error: "That figure couldn't be read right now." };
  }
}
