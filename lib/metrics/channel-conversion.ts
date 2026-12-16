// Conversion rate by channel: Shopify orders (by each buyer's last visit, lib/metrics/order-sources.ts) over Google Analytics sessions. The two name channels
// differently, so each row groups the GA channels that correspond to an order channel. The grouping is a judgement (written down here, shown on the screen),
// and a channel with no GA equivalent (messaging, which GA files under Direct or Unassigned) is left out rather than forced into a row.
import type { DateRange } from "@/lib/date-range";
import { ordersBySource } from "./order-sources";
import type { Window } from "./period";
import { trafficByChannel, type ChannelTraffic } from "./traffic";

export type ChannelGroup = { label: string; ga: readonly string[]; orders: readonly string[] };

export const CHANNEL_GROUPS: readonly ChannelGroup[] = [
  { label: "Meta ads", ga: ["Paid Social"], orders: ["Meta ads"] },
  { label: "Google ads", ga: ["Paid Search", "Paid Shopping", "Cross-network", "Paid Other"], orders: ["Google ads"] },
  { label: "Social, unpaid", ga: ["Organic Social", "Organic Video"], orders: ["Meta organic"] },
  { label: "Google search, unpaid", ga: ["Organic Search", "Organic Shopping"], orders: ["Google organic"] },
  { label: "AI assistants", ga: ["AI Assistant"], orders: ["Chatgpt.com"] },
  { label: "Direct and untagged", ga: ["Direct", "Unassigned"], orders: ["Direct"] },
  { label: "Referral", ga: ["Referral"], orders: ["Referral"] },
];

export type ChannelConversion = { label: string; sessions: number; orders: number; value: number; rate: number | null; gaChannels: string[] };

/** Pure: the GA rows and order rows regrouped into the channel groups. A group with no sessions and no orders is dropped. */
export function groupConversion(traffic: Pick<ChannelTraffic, "channel" | "sessions">[], orders: { channel: string; orders: number; value: number }[]): ChannelConversion[] {
  const ga = new Map(traffic.map((t) => [t.channel, t.sessions]));
  const ord = new Map(orders.map((o) => [o.channel, o]));
  const rows: ChannelConversion[] = [];
  for (const g of CHANNEL_GROUPS) {
    const sessions = g.ga.reduce((sum, c) => sum + (ga.get(c) ?? 0), 0);
    const matched = g.orders.map((c) => ord.get(c)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    const n = matched.reduce((sum, o) => sum + o.orders, 0);
    const value = matched.reduce((sum, o) => sum + o.value, 0);
    if (sessions === 0 && n === 0) continue;
    rows.push({ label: g.label, sessions, orders: n, value, rate: sessions > 0 ? n / sessions : null, gaChannels: g.ga.filter((c) => ga.has(c)) });
  }
  return rows.sort((a, b) => b.sessions - a.sessions);
}

export async function channelConversion(businessId: string, range: DateRange, w: Window): Promise<ChannelConversion[]> {
  const [traffic, orders] = await Promise.all([trafficByChannel(businessId, range), ordersBySource(businessId, w, "last")]);
  return groupConversion(traffic, orders);
}
