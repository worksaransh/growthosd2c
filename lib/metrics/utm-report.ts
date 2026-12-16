// Orders and revenue by the utm tags the buyer arrived with, from Shopify's / GoKwik's record of each order's first and last visit (order_attribution).
// Ad links are tagged by hand, so the same thing is written many ways ("Facebook" and "facebook", "paid-social" and "paid_social"). Source and medium are
// compared lower-case with dashes, dots and spaces read as underscores; a campaign is compared lower-case and trimmed. An order with no tag is "(not set)",
// never dropped, so the rows always add up to every order that stood in the period. Revenue is what the buyer paid less refunds; cancelled orders are left out.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type UtmModel = "first" | "last";
export type UtmDimension = "source" | "medium" | "campaign" | "combo";
export type UtmRow = { source: string | null; medium: string | null; campaign: string | null; orders: number; revenue: number };

export const NOT_SET = "(not set)";

const col = (model: UtmModel, field: "source" | "medium" | "campaign") => Prisma.raw(`a.${model}_${field}`);
const tag = (model: UtmModel, field: "source" | "medium") =>
  Prisma.sql`NULLIF(regexp_replace(lower(btrim(${col(model, field)})), '[-.\\s]+', '_', 'g'), '')`;
const campaignTag = (model: UtmModel) => Prisma.sql`NULLIF(lower(btrim(${col(model, "campaign")})), '')`;

export async function ordersByUtm(businessId: string, w: Window, model: UtmModel, dimension: UtmDimension): Promise<UtmRow[]> {
  const source = dimension === "source" || dimension === "combo" ? tag(model, "source") : Prisma.sql`NULL::text`;
  const medium = dimension === "medium" || dimension === "combo" ? tag(model, "medium") : Prisma.sql`NULL::text`;
  const campaign = dimension === "campaign" || dimension === "combo" ? campaignTag(model) : Prisma.sql`NULL::text`;
  const rows = await db.$queryRaw<{ source: string | null; medium: string | null; campaign: string | null; orders: number; revenue: unknown }[]>(Prisma.sql`
    SELECT ${source} AS source, ${medium} AS medium, ${campaign} AS campaign, COUNT(*)::int AS orders, COALESCE(SUM(o.total - o.refunded_total), 0) AS revenue
    FROM orders o
    LEFT JOIN order_attribution a ON a.business_id = o.business_id AND a.shopify_order_id = o.shopify_order_id
    WHERE o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL
    GROUP BY 1, 2, 3 ORDER BY SUM(o.total - o.refunded_total) DESC, 1, 2, 3`);
  return rows.map((r) => ({ ...r, revenue: Math.round(Number(r.revenue) * 100) / 100 }));
}

/** The label a row carries for the dimension asked for ("facebook / paid_social / spring-sale" for the combined view). */
export function utmLabel(row: UtmRow, dimension: UtmDimension): string {
  const part = (v: string | null) => v ?? NOT_SET;
  if (dimension === "source") return part(row.source);
  if (dimension === "medium") return part(row.medium);
  if (dimension === "campaign") return part(row.campaign);
  return [row.source, row.medium, row.campaign].map(part).join(" / ");
}
