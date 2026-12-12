// The few things worth doing today, worked out from the data already loaded: sources that have stopped updating, parcels with failed deliveries still open,
// and where in checkout the most carts were left. Each item says what it is, how big, and where to act. Nothing is invented: an item appears only when its
// number is above zero.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { freshnessLevel, sourceFreshness } from "@/lib/freshness/sources";
import { NDR, SHIPMENTS } from "./operations";
import type { Window } from "./period";

export type AttentionItem = { key: string; tone: "warning" | "info"; title: string; detail: string; href: string };

export async function attentionToday(businessId: string, last30: Window, now = new Date()): Promise<AttentionItem[]> {
  const items: AttentionItem[] = [];
  const [fresh, open, carts] = await Promise.all([
    sourceFreshness(businessId),
    db.$queryRaw<{ n: number; cod: number }[]>(Prisma.sql`
      WITH ${SHIPMENTS(businessId, last30)}
      SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE payment_type = 'cod')::int AS cod FROM s WHERE ${NDR} AND status IN ('ndr', 'shipped', 'in_transit')`),
    db.$queryRaw<{ stage: string; n: number }[]>(Prisma.sql`
      SELECT COALESCE(NULLIF(TRIM(drop_stage), ''), 'Not stated') AS stage, COUNT(*)::int AS n FROM abandoned_carts
      WHERE business_id = ${businessId} AND created_at >= ${last30.start} AND created_at < ${last30.end} GROUP BY 1 ORDER BY 2 DESC LIMIT 1`),
  ]);
  const stale = fresh.filter((f) => freshnessLevel(f, now) === "stale");
  if (stale.length) items.push({ key: "stale", tone: "warning", title: `${stale.map((s) => s.label).join(", ")} ${stale.length === 1 ? "has" : "have"} stopped updating`, detail: "Newer data hasn't arrived. Download the latest report or check the connection.", href: "/settings/connections" });
  const o = open[0];
  if (o && o.n > 0) items.push({ key: "ndr", tone: "warning", title: `${o.n} parcels with failed deliveries are still open`, detail: `${o.cod} of them are cash on delivery. Call the buyer or ask the courier to re-attempt before they go back.`, href: "/operations/ndr" });
  const c = carts[0];
  if (c && c.n > 0) items.push({ key: "carts", tone: "info", title: `Most abandoned carts are left at: ${c.stage}`, detail: `${c.n} carts in the last 30 days. See the steps buyers leave at, and which channels finish.`, href: "/marketing/abandoned-carts" });
  return items;
}
