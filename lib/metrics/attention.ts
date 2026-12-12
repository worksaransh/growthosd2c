// The few things worth doing today, worked out from the data already loaded: sources that have stopped updating, parcels with failed deliveries still open,
// and where in checkout the most carts were left. Each item says what it is, how big, and where to act. Nothing is invented: an item appears only when its
// number is above zero.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { freshnessLevel, sourceFreshness } from "@/lib/freshness/sources";
import { clarityPageSignals } from "./clarity";
import { codByCourier } from "./cod-cash";
import { NDR, SHIPMENTS } from "./operations";
import type { Window } from "./period";
import { slaTotals } from "./sla";

export type AttentionItem = { key: string; tone: "warning" | "info"; title: string; detail: string; href: string };

/** Most items shown on Home: the warnings come first, then the notes, so the list stays a short to-do and not a report. */
const MOST_ITEMS = 4;
const day = (d: Date) => d.toISOString().slice(0, 10);

export async function attentionToday(businessId: string, last30: Window, now = new Date()): Promise<AttentionItem[]> {
  const items: AttentionItem[] = [];
  const clarityRange = { from: day(new Date(now.getTime() - 14 * 86_400_000)), to: day(now) };
  const [fresh, open, carts, sla, cod, clarity] = await Promise.all([
    sourceFreshness(businessId),
    db.$queryRaw<{ n: number; cod: number }[]>(Prisma.sql`
      WITH ${SHIPMENTS(businessId, last30)}
      SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE payment_type = 'cod')::int AS cod FROM s WHERE ${NDR} AND status IN ('ndr', 'shipped', 'in_transit')`),
    db.$queryRaw<{ stage: string; n: number }[]>(Prisma.sql`
      SELECT COALESCE(NULLIF(TRIM(drop_stage), ''), 'Not stated') AS stage, COUNT(*)::int AS n FROM abandoned_carts
      WHERE business_id = ${businessId} AND created_at >= ${last30.start} AND created_at < ${last30.end} GROUP BY 1 ORDER BY 2 DESC LIMIT 1`),
    slaTotals(businessId, last30),
    codByCourier(businessId, last30),
    clarityPageSignals(businessId, clarityRange, ["RageClickCount"], 1),
  ]);
  const stale = fresh.filter((f) => freshnessLevel(f, now) === "stale");
  if (stale.length) items.push({ key: "stale", tone: "warning", title: `${stale.map((s) => s.label).join(", ")} ${stale.length === 1 ? "has" : "have"} stopped updating`, detail: "Newer data hasn't arrived. Download the latest report or check the connection.", href: "/settings/connections" });
  const o = open[0];
  if (o && o.n > 0) items.push({ key: "ndr", tone: "warning", title: `${o.n} parcels with failed deliveries are still open`, detail: `${o.cod} of them are cash on delivery. Call the buyer or ask the courier to re-attempt before they go back.`, href: "/operations/ndr" });
  const c = carts[0];
  if (c && c.n > 0) items.push({ key: "carts", tone: "info", title: `Most abandoned carts are left at: ${c.stage}`, detail: `${c.n} carts in the last 30 days. See the steps buyers leave at, and which channels finish.`, href: "/marketing/abandoned-carts" });
  if (sla.late > 0) items.push({ key: "late", tone: "warning", title: `${sla.late} parcels are past their promised delivery days`, detail: "Still on the way after the days a courier normally takes. Chase the oldest first.", href: "/operations/sla" });
  const unpaid = cod.reduce((sum, row) => sum + row.olderThan15, 0);
  if (unpaid > 0) items.push({ key: "cod", tone: "warning", title: `₹${Math.round(unpaid).toLocaleString("en-IN")} of COD cash has waited over 15 days`, detail: "Delivered parcels with no sign the courier has paid. See which couriers and which parcels.", href: "/payments/cod-cash" });
  const rage = clarity.pages[0];
  if (rage && (rage.counts.RageClickCount ?? 0) > 0) items.push({ key: "rage", tone: "info", title: `Most rage clicks (last 14 days): ${rage.url.replace(/^https?:\/\/[^/]+/, "") || "/"}`, detail: `${rage.counts.RageClickCount} sessions where buyers clicked repeatedly in frustration. Open the page and look for something that looks clickable but isn't.`, href: "/marketing/behavior" });
  const rank = (i: AttentionItem) => (i.tone === "warning" ? 0 : 1);
  return items.sort((a, b) => rank(a) - rank(b)).slice(0, MOST_ITEMS);
}
