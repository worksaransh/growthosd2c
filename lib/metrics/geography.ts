// Where orders go and where parcels fail: by state (orders, revenue, parcels, failed deliveries, returns) and by pincode (the pincodes returning the most parcels).
// States come from the parcel when it has one, else from the order it is tied to, so a parcel never loses its place for want of one file.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { NDR, SHIPMENTS } from "./operations";
import type { Window } from "./period";

export type StateRow = { state: string; orders: number; revenue: number; parcels: number; failed: number; returned: number; cod: number };
export type PincodeRow = { pincode: string; city: string | null; state: string | null; parcels: number; failed: number; returned: number; cod: number };

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;

export async function geographyByState(businessId: string, w: Window, limit = 40): Promise<StateRow[]> {
  const [orders, parcels] = await Promise.all([
    db.$queryRaw<{ state: string; orders: number; revenue: unknown }[]>(Prisma.sql`
      SELECT COALESCE(NULLIF(TRIM(shipping_state), ''), 'Not stated') AS state, COUNT(*)::int AS orders, COALESCE(SUM(total - refunded_total), 0) AS revenue
      FROM orders WHERE business_id = ${businessId} AND order_date >= ${w.start} AND order_date < ${w.end} AND cancelled_at IS NULL GROUP BY 1`),
    db.$queryRaw<{ state: string; parcels: number; failed: number; returned: number; cod: number }[]>(Prisma.sql`
      WITH ${SHIPMENTS(businessId, w)}
      SELECT COALESCE(NULLIF(TRIM(state), ''), 'Not stated') AS state, COUNT(*)::int AS parcels, COUNT(*) FILTER (WHERE ${NDR})::int AS failed,
             COUNT(*) FILTER (WHERE status = 'rto')::int AS returned, COUNT(*) FILTER (WHERE payment_type = 'cod')::int AS cod
      FROM s GROUP BY 1`),
  ]);
  const by = new Map<string, StateRow>();
  const row = (state: string): StateRow => by.get(state) ?? { state, orders: 0, revenue: 0, parcels: 0, failed: 0, returned: 0, cod: 0 };
  for (const o of orders) by.set(o.state, { ...row(o.state), orders: o.orders, revenue: r2(n(o.revenue)) });
  for (const p of parcels) by.set(p.state, { ...row(p.state), parcels: p.parcels, failed: p.failed, returned: p.returned, cod: p.cod });
  return [...by.values()].sort((a, b) => b.orders + b.parcels - (a.orders + a.parcels)).slice(0, limit);
}

/** Pincodes with at least `minParcels` parcels, those returning the most first. */
export async function worstPincodes(businessId: string, w: Window, minParcels = 5, limit = 20): Promise<PincodeRow[]> {
  return db.$queryRaw<PincodeRow[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT pincode, MAX(city) AS city, MAX(state) AS state, COUNT(*)::int AS parcels, COUNT(*) FILTER (WHERE ${NDR})::int AS failed,
           COUNT(*) FILTER (WHERE status = 'rto')::int AS returned, COUNT(*) FILTER (WHERE payment_type = 'cod')::int AS cod
    FROM s WHERE pincode IS NOT NULL AND TRIM(pincode) <> '' GROUP BY pincode HAVING COUNT(*) >= ${minParcels}
    ORDER BY COUNT(*) FILTER (WHERE status = 'rto') DESC, COUNT(*) DESC, pincode LIMIT ${limit}`);
}
