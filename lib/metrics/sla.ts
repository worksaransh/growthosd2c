// Delivery-time scorecard: how many delivered parcels beat a delivery promise, by courier and by zone, and which parcels are stuck. The promise is per zone
// (pickup to delivery, in days) and is an ASSUMPTION typical of courier rate cards, not read from a contract: change SLA_DAYS when the real contract is known.
// Parcels count in the period of their pickup day, like every shipping figure (lib/metrics/operations.ts).
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { SHIPMENTS } from "./operations";
import type { Window } from "./period";

/** Promised days from pickup to delivery, by the zone the courier reports. A zone not listed gets DEFAULT_SLA_DAYS. */
export const SLA_DAYS: Record<string, number> = { LOCAL: 2, METROS: 3, REGIONAL: 4, ROI: 6, SPECIAL: 8 };
export const DEFAULT_SLA_DAYS = 6;

// Built from the constants above (numbers only, never from a request), so it can be written into the SQL as plain numbers.
const TARGET = Prisma.raw(
  `CASE upper(COALESCE(zone, '')) ${Object.entries(SLA_DAYS).map(([zone, days]) => `WHEN '${zone}' THEN ${Number(days)}`).join(" ")} ELSE ${Number(DEFAULT_SLA_DAYS)} END`,
);

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const fOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const round1 = (value: number) => Math.round(value * 10) / 10;

export type SlaDimension = "courier" | "zone";
const DIMENSION_SQL: Record<SlaDimension, Prisma.Sql> = { courier: Prisma.sql`courier`, zone: Prisma.sql`zone` };

export type SlaRow = {
  key: string;
  /** Parcels picked up in the period. */
  parcels: number;
  /** Delivered parcels that have both dates, the ones the timing is judged over. */
  delivered: number;
  onTime: number;
  medianDays: number | null;
  p90Days: number | null;
  /** Still on the way (or failed delivery) and already past their promise. */
  late: number;
};

type Raw = Record<keyof SlaRow, unknown>;

/** On-time share, delivery time and late-in-transit count, by courier or zone. Biggest first. */
export async function slaBy(businessId: string, w: Window, dimension: SlaDimension, limit = 30): Promise<SlaRow[]> {
  const rows = await db.$queryRaw<Raw[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)},
    t AS (
      SELECT *, ${TARGET} AS target,
             EXTRACT(EPOCH FROM (delivered_at - shipped_at)) / 86400 AS days,
             EXTRACT(EPOCH FROM (now() - shipped_at)) / 86400 AS age
      FROM s
    )
    SELECT COALESCE(NULLIF(TRIM(${DIMENSION_SQL[dimension]}), ''), 'Not stated') AS key,
           COUNT(*)::int AS parcels,
           COUNT(*) FILTER (WHERE status = 'delivered' AND days IS NOT NULL)::int AS delivered,
           COUNT(*) FILTER (WHERE status = 'delivered' AND days IS NOT NULL AND days <= target)::int AS "onTime",
           (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days) FILTER (WHERE status = 'delivered' AND days IS NOT NULL))::float8 AS "medianDays",
           (PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY days) FILTER (WHERE status = 'delivered' AND days IS NOT NULL))::float8 AS "p90Days",
           COUNT(*) FILTER (WHERE status IN ('shipped', 'in_transit', 'ndr') AND age > target)::int AS late
    FROM t GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT ${limit}`);
  return rows.map((r) => ({
    key: String(r.key), parcels: f(r.parcels), delivered: f(r.delivered), onTime: f(r.onTime),
    medianDays: fOrNull(r.medianDays) === null ? null : round1(f(r.medianDays)), p90Days: fOrNull(r.p90Days) === null ? null : round1(f(r.p90Days)), late: f(r.late),
  }));
}

export type SlaTotals = Pick<SlaRow, "parcels" | "delivered" | "onTime" | "medianDays" | "p90Days" | "late">;

export async function slaTotals(businessId: string, w: Window): Promise<SlaTotals> {
  const [row] = await db.$queryRaw<Raw[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)},
    t AS (
      SELECT *, ${TARGET} AS target,
             EXTRACT(EPOCH FROM (delivered_at - shipped_at)) / 86400 AS days,
             EXTRACT(EPOCH FROM (now() - shipped_at)) / 86400 AS age
      FROM s
    )
    SELECT COUNT(*)::int AS parcels,
           COUNT(*) FILTER (WHERE status = 'delivered' AND days IS NOT NULL)::int AS delivered,
           COUNT(*) FILTER (WHERE status = 'delivered' AND days IS NOT NULL AND days <= target)::int AS "onTime",
           (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY days) FILTER (WHERE status = 'delivered' AND days IS NOT NULL))::float8 AS "medianDays",
           (PERCENTILE_CONT(0.9) WITHIN GROUP (ORDER BY days) FILTER (WHERE status = 'delivered' AND days IS NOT NULL))::float8 AS "p90Days",
           COUNT(*) FILTER (WHERE status IN ('shipped', 'in_transit', 'ndr') AND age > target)::int AS late
    FROM t`);
  return {
    parcels: f(row?.parcels), delivered: f(row?.delivered), onTime: f(row?.onTime),
    medianDays: fOrNull(row?.medianDays) === null ? null : round1(f(row?.medianDays)), p90Days: fOrNull(row?.p90Days) === null ? null : round1(f(row?.p90Days)), late: f(row?.late),
  };
}

export type StuckParcel = { awb: string; courier: string; zone: string | null; state: string | null; status: string; shippedAt: Date; ageDays: number; targetDays: number; payment: string | null; value: number | null };

/** Parcels still on the way or in failed delivery after their promise has passed, oldest first. Judged as of now, over parcels picked up in the period. */
export async function stuckParcels(businessId: string, w: Window, limit = 25): Promise<StuckParcel[]> {
  const rows = await db.$queryRaw<(Record<string, unknown>)[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)},
    t AS (SELECT *, ${TARGET} AS target, EXTRACT(EPOCH FROM (now() - shipped_at)) / 86400 AS age FROM s)
    SELECT awb, courier, zone, state, status, shipped_at AS "shippedAt", age::float8 AS "ageDays", target::int AS "targetDays", payment_type AS payment, order_value::float8 AS value
    FROM t WHERE status IN ('shipped', 'in_transit', 'ndr') AND age > target AND shipped_at IS NOT NULL
    ORDER BY age DESC LIMIT ${limit}`);
  return rows.map((r) => ({
    awb: String(r.awb), courier: String(r.courier ?? ""), zone: (r.zone as string | null) ?? null, state: (r.state as string | null) ?? null, status: String(r.status),
    shippedAt: r.shippedAt as Date, ageDays: round1(f(r.ageDays)), targetDays: f(r.targetDays), payment: (r.payment as string | null) ?? null, value: fOrNull(r.value),
  }));
}
