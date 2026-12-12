// Cash-on-delivery money the couriers hold: COD parcels delivered, how much has a remittance date, and how long the rest has been waiting since delivery.
// The Prozo report loaded so far carries no remittance date, so "not yet marked paid" is every delivered COD parcel until a remittance report is loaded;
// the screen says so. Parcels count in the period of their pickup day, like every shipping figure (lib/metrics/operations.ts).
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { SHIPMENTS } from "./operations";
import type { Window } from "./period";

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const fOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

export type CodCash = {
  /** Delivered COD parcels and the cash they collected. */
  parcels: number;
  collected: number;
  /** The part with a remittance date, and how many parcels that is: zero means no report loaded says when money was paid. */
  remitted: number;
  remittedParcels: number;
  /** Delivered COD parcels with no remittance date, and their cash. */
  waiting: number;
  waitingParcels: number;
  oldestWaitingDays: number | null;
  /** COD parcels that came back (RTO): no cash was collected. */
  rtoParcels: number;
};

export async function codCash(businessId: string, w: Window): Promise<CodCash> {
  const [r] = await db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT COUNT(*) FILTER (WHERE status = 'delivered')::int AS parcels,
           COALESCE(SUM(cod_amount) FILTER (WHERE status = 'delivered'), 0)::float8 AS collected,
           COALESCE(SUM(cod_amount) FILTER (WHERE status = 'delivered' AND cod_remitted_at IS NOT NULL), 0)::float8 AS remitted,
           COUNT(*) FILTER (WHERE status = 'delivered' AND cod_remitted_at IS NOT NULL)::int AS "remittedParcels",
           COALESCE(SUM(cod_amount) FILTER (WHERE status = 'delivered' AND cod_remitted_at IS NULL), 0)::float8 AS waiting,
           COUNT(*) FILTER (WHERE status = 'delivered' AND cod_remitted_at IS NULL)::int AS "waitingParcels",
           (MAX(EXTRACT(EPOCH FROM (now() - delivered_at)) / 86400) FILTER (WHERE status = 'delivered' AND cod_remitted_at IS NULL))::float8 AS "oldestWaitingDays",
           COUNT(*) FILTER (WHERE status = 'rto')::int AS "rtoParcels"
    FROM s WHERE payment_type = 'cod'`);
  return {
    parcels: f(r?.parcels), collected: f(r?.collected), remitted: f(r?.remitted), remittedParcels: f(r?.remittedParcels), waiting: f(r?.waiting), waitingParcels: f(r?.waitingParcels),
    oldestWaitingDays: fOrNull(r?.oldestWaitingDays) === null ? null : Math.floor(f(r?.oldestWaitingDays)), rtoParcels: f(r?.rtoParcels),
  };
}

export const AGEING_BUCKETS = ["0-7 days", "8-15 days", "16-30 days", "Over 30 days", "Delivery date not stated"] as const;
export type AgeingRow = { bucket: (typeof AGEING_BUCKETS)[number]; parcels: number; cash: number };

/** Waiting cash by days since delivery. Couriers usually pay COD within about a week to ten days, so the older buckets are the ones to chase. */
export async function codAgeing(businessId: string, w: Window): Promise<AgeingRow[]> {
  const rows = await db.$queryRaw<{ bucket: string; parcels: number; cash: number }[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT CASE WHEN delivered_at IS NULL THEN 'Delivery date not stated'
                WHEN now() - delivered_at <= interval '7 days' THEN '0-7 days'
                WHEN now() - delivered_at <= interval '15 days' THEN '8-15 days'
                WHEN now() - delivered_at <= interval '30 days' THEN '16-30 days'
                ELSE 'Over 30 days' END AS bucket,
           COUNT(*)::int AS parcels, COALESCE(SUM(cod_amount), 0)::float8 AS cash
    FROM s WHERE payment_type = 'cod' AND status = 'delivered' AND cod_remitted_at IS NULL GROUP BY 1`);
  const by = new Map(rows.map((r) => [r.bucket, r]));
  return AGEING_BUCKETS.map((bucket) => ({ bucket, parcels: f(by.get(bucket)?.parcels), cash: f(by.get(bucket)?.cash) })).filter((r) => r.parcels > 0);
}

export type CourierCash = { courier: string; parcels: number; cash: number; olderThan15: number; oldestDays: number | null };

/** Waiting cash per courier, and how much of it has waited more than 15 days. Biggest first. */
export async function codByCourier(businessId: string, w: Window): Promise<CourierCash[]> {
  const rows = await db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT COALESCE(NULLIF(TRIM(courier), ''), 'Not stated') AS courier, COUNT(*)::int AS parcels, COALESCE(SUM(cod_amount), 0)::float8 AS cash,
           COALESCE(SUM(cod_amount) FILTER (WHERE delivered_at IS NOT NULL AND now() - delivered_at > interval '15 days'), 0)::float8 AS "olderThan15",
           (MAX(EXTRACT(EPOCH FROM (now() - delivered_at)) / 86400))::float8 AS "oldestDays"
    FROM s WHERE payment_type = 'cod' AND status = 'delivered' AND cod_remitted_at IS NULL GROUP BY 1 ORDER BY SUM(cod_amount) DESC NULLS LAST, 1`);
  return rows.map((r) => ({ courier: String(r.courier), parcels: f(r.parcels), cash: f(r.cash), olderThan15: f(r.olderThan15), oldestDays: fOrNull(r.oldestDays) === null ? null : Math.floor(f(r.oldestDays)) }));
}

export type WaitingParcel = { awb: string; courier: string; deliveredAt: Date | null; ageDays: number | null; cash: number; state: string | null };

/** The oldest delivered COD parcels with no remittance date: the list to take to the courier. */
export async function oldestWaiting(businessId: string, w: Window, limit = 25): Promise<WaitingParcel[]> {
  const rows = await db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT awb, courier, delivered_at AS "deliveredAt", (EXTRACT(EPOCH FROM (now() - delivered_at)) / 86400)::float8 AS "ageDays", COALESCE(cod_amount, 0)::float8 AS cash, state
    FROM s WHERE payment_type = 'cod' AND status = 'delivered' AND cod_remitted_at IS NULL AND delivered_at IS NOT NULL
    ORDER BY delivered_at ASC LIMIT ${limit}`);
  return rows.map((r) => ({ awb: String(r.awb), courier: String(r.courier ?? ""), deliveredAt: (r.deliveredAt as Date | null) ?? null, ageDays: fOrNull(r.ageDays) === null ? null : Math.floor(f(r.ageDays)), cash: f(r.cash), state: (r.state as string | null) ?? null }));
}
