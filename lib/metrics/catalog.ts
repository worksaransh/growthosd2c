// The product catalog next to what sold: every product Shopify lists (sold or not), its status, price, stock and what it sold in the period.
// Units and revenue are matched to the catalog by SKU (a product's variants add up). Revenue is items less discounts, orders that stood only. Stock is the
// latest count per SKU and location, summed; null when no stock count has the SKU.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type CatalogRow = {
  id: string;
  title: string;
  status: string | null;
  type: string | null;
  vendor: string | null;
  variants: number;
  priceFrom: number | null;
  priceTo: number | null;
  stock: number | null;
  units: number;
  revenue: number;
};

export async function hasCatalog(businessId: string): Promise<boolean> {
  return (await db.product.count({ where: { businessId }, take: 1 })) > 0;
}

export async function catalogWithSales(businessId: string, w: Window): Promise<CatalogRow[]> {
  const rows = await db.$queryRaw<{ id: string; title: string; status: string | null; type: string | null; vendor: string | null; variants: number; price_from: unknown; price_to: unknown; stock: unknown; units: unknown; revenue: unknown }[]>(Prisma.sql`
    WITH sold AS (
      SELECT lower(btrim(oi.sku)) AS sku_key, SUM(oi.quantity) AS units, SUM(oi.unit_price * oi.quantity - oi.discount_amount) AS revenue
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL AND NULLIF(btrim(oi.sku), '') IS NOT NULL
      GROUP BY 1
    ),
    latest AS (SELECT MAX(as_of_date) AS d FROM stock_levels WHERE business_id = ${businessId}),
    stock AS (
      SELECT lower(btrim(s.sku)) AS sku_key, SUM(COALESCE(s.available, s.on_hand, 0)) AS qty
      FROM stock_levels s, latest WHERE s.business_id = ${businessId} AND s.as_of_date = latest.d GROUP BY 1
    )
    SELECT p.id, p.title, p.status, p.category AS type, p.vendor, COUNT(v.id)::int AS variants, MIN(v.price) AS price_from, MAX(v.price) AS price_to,
           SUM(stock.qty) AS stock, COALESCE(SUM(sold.units), 0) AS units, COALESCE(SUM(sold.revenue), 0) AS revenue
    FROM products p
    LEFT JOIN variants v ON v.product_id = p.id
    LEFT JOIN sold ON sold.sku_key = lower(btrim(v.sku))
    LEFT JOIN stock ON stock.sku_key = lower(btrim(v.sku))
    WHERE p.business_id = ${businessId}
    GROUP BY p.id ORDER BY COALESCE(SUM(sold.revenue), 0) DESC, p.title`);
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return rows.map((r) => ({ id: r.id, title: r.title, status: r.status, type: r.type, vendor: r.vendor, variants: r.variants, priceFrom: n(r.price_from), priceTo: n(r.price_to), stock: n(r.stock), units: Number(r.units), revenue: Math.round(Number(r.revenue) * 100) / 100 }));
}
