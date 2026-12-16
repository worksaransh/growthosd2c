// What discount codes did: orders using each, the discount given, and how those orders compare with orders that used none. An order can carry several codes
// (kept as one comma-separated text), so each code is counted on the orders that name it and the order's discount is split evenly between its codes.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type CouponRow = { code: string; orders: number; revenue: number; discount: number; aov: number | null; discountShare: number | null };
export type CouponSummary = { orders: number; withCode: number; discount: number; aovWith: number | null; aovWithout: number | null };

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;
const WHERE = (businessId: string, w: Window) => Prisma.sql`o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL`;

export async function couponSummary(businessId: string, w: Window): Promise<CouponSummary> {
  const [row] = await db.$queryRaw<{ orders: number; withCode: number; discount: unknown; revWith: unknown; revWithout: unknown }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS orders, COUNT(*) FILTER (WHERE COALESCE(TRIM(o.discount_codes), '') <> '')::int AS "withCode",
           COALESCE(SUM(o.discount_total) FILTER (WHERE COALESCE(TRIM(o.discount_codes), '') <> ''), 0) AS discount,
           COALESCE(SUM(o.total) FILTER (WHERE COALESCE(TRIM(o.discount_codes), '') <> ''), 0) AS "revWith",
           COALESCE(SUM(o.total) FILTER (WHERE COALESCE(TRIM(o.discount_codes), '') = ''), 0) AS "revWithout"
    FROM orders o WHERE ${WHERE(businessId, w)}`);
  const orders = row?.orders ?? 0, withCode = row?.withCode ?? 0;
  return { orders, withCode, discount: r2(n(row?.discount)), aovWith: withCode ? r2(n(row?.revWith) / withCode) : null, aovWithout: orders - withCode ? r2(n(row?.revWithout) / (orders - withCode)) : null };
}

export async function couponTable(businessId: string, w: Window, limit = 25): Promise<CouponRow[]> {
  const rows = await db.$queryRaw<{ code: string; orders: number; revenue: unknown; discount: unknown; subtotal: unknown }[]>(Prisma.sql`
    SELECT UPPER(TRIM(c.code)) AS code, COUNT(*)::int AS orders, COALESCE(SUM(o.total), 0) AS revenue,
           COALESCE(SUM(o.discount_total / c.n), 0) AS discount, COALESCE(SUM(o.subtotal), 0) AS subtotal
    FROM orders o
    CROSS JOIN LATERAL (SELECT code, COUNT(*) OVER () AS n FROM unnest(string_to_array(o.discount_codes, ',')) AS code WHERE TRIM(code) <> '') c
    WHERE ${WHERE(businessId, w)} AND COALESCE(TRIM(o.discount_codes), '') <> ''
    GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT ${limit}`);
  return rows.map((r) => {
    const revenue = r2(n(r.revenue)), discount = r2(n(r.discount)), subtotal = n(r.subtotal);
    return { code: r.code, orders: r.orders, revenue, discount, aov: r.orders ? r2(revenue / r.orders) : null, discountShare: subtotal > 0 ? discount / subtotal : null };
  });
}
