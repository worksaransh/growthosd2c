// Shipping, delivery, return-to-origin and failed-delivery figures, straight from the shipments in the database. Every figure
// follows docs/metric-definitions.md.
//
// A shipment counts in the period of its PICKUP day (in the business's time zone), and is judged by how its journey stands
// in the latest report. So a parcel picked up last week may still be on its way: it is counted as "on the way", not as
// delivered or returned, and the delivery and return rates are worked out only over parcels whose journey has ended.
//
// A shipment is tied to its Shopify order by the order reference the courier's report gives; where the report leaves out the
// payment mode, the state or the order value, the order's own are used. What a column did not report is null (not zero), so
// costs are summed only over the parcels that came with a charge, and the screens say how many that is.
import { COMPANY_SQL, MODE_SQL } from "./courier-service";
import { Prisma } from "@/generated/prisma/client";
import type { DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { gapsWithin, type ImportCoverage } from "./coverage";
import { COURIER_SOURCES } from "@/lib/couriers";
import { importedSpans } from "./import-spans";
import { eachDay, type Window } from "./period";

export type ShipmentCoverage = ImportCoverage;

/** The first and last pickup day, in the business's time zone, and the days between that no imported file covered. */
export async function shipmentCoverage(businessId: string, timeZone: string): Promise<ShipmentCoverage> {
  const [row] = await db.$queryRaw<{ from: string | null; to: string | null }[]>(Prisma.sql`
    SELECT to_char((MIN(shipped_at) AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "from",
           to_char((MAX(shipped_at) AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "to"
    FROM shipments WHERE business_id = ${businessId} AND shipped_at IS NOT NULL`);
  if (!row?.from || !row.to) return null;
  return { from: row.from, to: row.to, gaps: gapsWithin(await importedSpans(businessId, COURIER_SOURCES, ["shipments"]), row.from, row.to) };
}

// The shipments of the period, with the order's payment mode, state and value filled in where the report left them out, and
// each parcel's total charge (the report's own total, else the parts added up, else unknown). The one place that decides what
// "a shipment in the period" means; every query below starts from it.
export const SHIPMENTS = (businessId: string, w: Window) => Prisma.sql`
  s AS (
    SELECT sh.id, sh.awb, sh.courier, sh.order_ref, sh.status::text AS status, sh.raw_status, sh.shipped_at, sh.delivered_at, sh.rto_at,
           sh.cod_amount, sh.cod_remitted_at, sh.ndr_attempts, sh.ndr_reason, sh.zone, sh.city, sh.pincode, sh.warehouse_name,
           COALESCE(sh.payment_type, o.payment_type) AS payment_type,
           COALESCE(sh.state, o.shipping_state) AS state,
           COALESCE(sh.order_value, o.total) AS order_value,
           CASE WHEN sh.total_charges IS NOT NULL THEN sh.total_charges
                WHEN sh.forward_shipping_cost IS NULL AND sh.cod_fee IS NULL AND sh.rto_cost IS NULL AND sh.other_charges IS NULL THEN NULL
                ELSE COALESCE(sh.forward_shipping_cost, 0) + COALESCE(sh.cod_fee, 0) + COALESCE(sh.rto_cost, 0) + COALESCE(sh.other_charges, 0) END AS cost,
           (o.id IS NOT NULL) AS matched
    FROM shipments sh
    LEFT JOIN LATERAL (
      SELECT o2.id, o2.payment_type, o2.shipping_state, o2.total FROM orders o2
      WHERE o2.business_id = sh.business_id AND (sh.order_ref IS NOT NULL OR sh.linked_order_id IS NOT NULL)
        AND (lower(regexp_replace(o2.order_number, '^#+', '')) = lower(sh.order_ref) OR o2.shopify_order_id = sh.order_ref OR o2.shopify_order_id = sh.linked_order_id)
      LIMIT 1
    ) o ON true
    WHERE sh.business_id = ${businessId} AND sh.shipped_at >= ${w.start} AND sh.shipped_at < ${w.end}
  )`;

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const fOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type ShipmentSummary = {
  shipments: number;
  delivered: number;
  rto: number;
  /** Parcels whose latest status is a failed delivery attempt. */
  ndr: number;
  /** Picked up, or on the way. */
  inTransit: number;
  cancelled: number;
  lost: number;
  /** Parcels with at least one failed delivery attempt, or in that state now; and how those ended. */
  ndrShipments: number;
  ndrDelivered: number;
  ndrRto: number;
  ndrOpen: number;
  /** Mean days from pickup to delivery over delivered parcels with both dates. Null when there are none. */
  avgDeliveryDays: number | null;
  medianDeliveryDays: number | null;
  /** What the couriers charged, over the parcels that came with a charge. */
  cost: number;
  shipmentsWithCost: number;
  /** The order value of those same parcels, so cost can be shown as a share of it. */
  valueWithCost: number;
  rtoCost: number;
  /** The order value of the parcels that came back. */
  rtoValue: number;
  codShipments: number;
  /** Cash collected on delivery for parcels that arrived, and how much of it the courier has paid back. */
  codCollected: number;
  codRemitted: number;
  /** Parcels whose order was found in Shopify's export, for the reconciliation screen. */
  matched: number;
};

type SummaryRow = Record<keyof ShipmentSummary, unknown>;

export const NDR = Prisma.sql`(ndr_attempts > 0 OR status = 'ndr')`;

const SUMMARY = Prisma.sql`
  COUNT(*)::int AS shipments,
  COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered,
  COUNT(*) FILTER (WHERE status = 'rto')::int AS rto,
  COUNT(*) FILTER (WHERE status = 'ndr')::int AS ndr,
  COUNT(*) FILTER (WHERE status IN ('shipped', 'in_transit'))::int AS "inTransit",
  COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
  COUNT(*) FILTER (WHERE status = 'lost')::int AS lost,
  COUNT(*) FILTER (WHERE ${NDR})::int AS "ndrShipments",
  COUNT(*) FILTER (WHERE ${NDR} AND status = 'delivered')::int AS "ndrDelivered",
  COUNT(*) FILTER (WHERE ${NDR} AND status = 'rto')::int AS "ndrRto",
  COUNT(*) FILTER (WHERE ${NDR} AND status IN ('ndr', 'shipped', 'in_transit'))::int AS "ndrOpen",
  AVG(EXTRACT(EPOCH FROM (delivered_at - shipped_at)) / 86400) FILTER (WHERE status = 'delivered' AND delivered_at IS NOT NULL)::float8 AS "avgDeliveryDays",
  (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (delivered_at - shipped_at)) / 86400) FILTER (WHERE status = 'delivered' AND delivered_at IS NOT NULL))::float8 AS "medianDeliveryDays",
  COALESCE(SUM(cost), 0)::float8 AS cost,
  COUNT(cost)::int AS "shipmentsWithCost",
  COALESCE(SUM(order_value) FILTER (WHERE cost IS NOT NULL), 0)::float8 AS "valueWithCost",
  COALESCE(SUM(cost) FILTER (WHERE status = 'rto'), 0)::float8 AS "rtoCost",
  COALESCE(SUM(order_value) FILTER (WHERE status = 'rto'), 0)::float8 AS "rtoValue",
  COUNT(*) FILTER (WHERE payment_type = 'cod')::int AS "codShipments",
  COALESCE(SUM(cod_amount) FILTER (WHERE status = 'delivered' AND payment_type = 'cod'), 0)::float8 AS "codCollected",
  COALESCE(SUM(cod_amount) FILTER (WHERE status = 'delivered' AND payment_type = 'cod' AND cod_remitted_at IS NOT NULL), 0)::float8 AS "codRemitted",
  COUNT(*) FILTER (WHERE matched)::int AS matched`;

function summarize(row: SummaryRow): ShipmentSummary {
  return {
    shipments: f(row.shipments),
    delivered: f(row.delivered),
    rto: f(row.rto),
    ndr: f(row.ndr),
    inTransit: f(row.inTransit),
    cancelled: f(row.cancelled),
    lost: f(row.lost),
    ndrShipments: f(row.ndrShipments),
    ndrDelivered: f(row.ndrDelivered),
    ndrRto: f(row.ndrRto),
    ndrOpen: f(row.ndrOpen),
    avgDeliveryDays: fOrNull(row.avgDeliveryDays),
    medianDeliveryDays: fOrNull(row.medianDeliveryDays),
    cost: round2(f(row.cost)),
    shipmentsWithCost: f(row.shipmentsWithCost),
    valueWithCost: round2(f(row.valueWithCost)),
    rtoCost: round2(f(row.rtoCost)),
    rtoValue: round2(f(row.rtoValue)),
    codShipments: f(row.codShipments),
    codCollected: round2(f(row.codCollected)),
    codRemitted: round2(f(row.codRemitted)),
    matched: f(row.matched),
  };
}

export const EMPTY_SHIPMENTS: ShipmentSummary = summarize({} as SummaryRow);

export async function shipmentSummary(businessId: string, w: Window): Promise<ShipmentSummary> {
  const [row] = await db.$queryRaw<SummaryRow[]>(Prisma.sql`WITH ${SHIPMENTS(businessId, w)} SELECT ${SUMMARY} FROM s`);
  return summarize(row);
}

export type DailyShipments = { day: string; shipments: number; delivered: number; rto: number };

/** One row per calendar day in the range (days with no pickups as zeros), so a chart has no gaps. */
export async function shipmentsByDay(businessId: string, w: Window, range: DateRange, timeZone: string): Promise<DailyShipments[]> {
  const rows = await db.$queryRaw<{ day: string; shipments: number; delivered: number; rto: number }[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT to_char((shipped_at AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS day,
           COUNT(*)::int AS shipments, COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered, COUNT(*) FILTER (WHERE status = 'rto')::int AS rto
    FROM s GROUP BY 1 ORDER BY 1`);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return eachDay(range).map((day) => ({ day, shipments: byDay.get(day)?.shipments ?? 0, delivered: byDay.get(day)?.delivered ?? 0, rto: byDay.get(day)?.rto ?? 0 }));
}

export type ShipmentDimension = "courier" | "state" | "payment_type" | "zone" | "warehouse" | "courier_company" | "service_mode";

// Fixed expressions, never taken from a request.
const DIMENSION_SQL: Record<ShipmentDimension, Prisma.Sql> = {
  courier: Prisma.sql`courier`,
  state: Prisma.sql`state`,
  payment_type: Prisma.sql`payment_type`,
  zone: Prisma.sql`zone`,
  warehouse: Prisma.sql`warehouse_name`,
  // The company and the air or surface mode inside a service name such as Xpressbees_FWD_AIR_REG (see courier-service.ts).
  courier_company: Prisma.raw(COMPANY_SQL),
  service_mode: Prisma.raw(MODE_SQL),
};

export type ShipmentSlice = Pick<ShipmentSummary, "shipments" | "delivered" | "rto" | "ndr" | "inTransit" | "cancelled" | "ndrShipments" | "avgDeliveryDays" | "cost" | "shipmentsWithCost" | "rtoCost" | "rtoValue" | "codCollected" | "codRemitted"> & { key: string };

/** The same figures split by courier, courier company, air or surface, warehouse, state, payment mode or zone; the biggest first. A parcel with no value for it is "Not stated". */
export async function shipmentsBy(businessId: string, w: Window, dimension: ShipmentDimension, limit = 100): Promise<ShipmentSlice[]> {
  const rows = await db.$queryRaw<(SummaryRow & { key: string })[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT COALESCE(NULLIF(TRIM(${DIMENSION_SQL[dimension]}), ''), 'Not stated') AS key, ${SUMMARY}
    FROM s GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT ${limit}`);
  return rows.map((row) => {
    const s = summarize(row);
    return {
      key: row.key,
      shipments: s.shipments, delivered: s.delivered, rto: s.rto, ndr: s.ndr, inTransit: s.inTransit, cancelled: s.cancelled, ndrShipments: s.ndrShipments, avgDeliveryDays: s.avgDeliveryDays,
      cost: s.cost, shipmentsWithCost: s.shipmentsWithCost, rtoCost: s.rtoCost, rtoValue: s.rtoValue, codCollected: s.codCollected, codRemitted: s.codRemitted,
    };
  });
}

export type NdrReasonRow = { reason: string; shipments: number; delivered: number; rto: number; open: number };

/** Why couriers couldn't deliver, and how those parcels ended. */
export async function ndrReasons(businessId: string, w: Window): Promise<NdrReasonRow[]> {
  const rows = await db.$queryRaw<NdrReasonRow[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT COALESCE(NULLIF(TRIM(ndr_reason), ''), 'No reason given') AS reason, COUNT(*)::int AS shipments,
           COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered, COUNT(*) FILTER (WHERE status = 'rto')::int AS rto,
           COUNT(*) FILTER (WHERE status IN ('ndr', 'shipped', 'in_transit'))::int AS open
    FROM s WHERE ${NDR} GROUP BY 1 ORDER BY 2 DESC, 1`);
  return rows;
}

export type ShipmentRow = {
  awb: string;
  orderRef: string | null;
  courier: string;
  status: string;
  rawStatus: string | null;
  pickedUp: Date;
  deliveredAt: Date | null;
  rtoAt: Date | null;
  paymentType: string | null;
  state: string | null;
  city: string | null;
  orderValue: number | null;
  cost: number | null;
  ndrAttempts: number;
  matched: boolean;
};

/** The parcels of the period, newest pickup first. */
export async function shipmentList(businessId: string, w: Window, options: { limit: number; offset?: number }): Promise<ShipmentRow[]> {
  const rows = await db.$queryRaw<
    { awb: string; order_ref: string | null; courier: string; status: string; raw_status: string | null; shipped_at: Date; delivered_at: Date | null; rto_at: Date | null; payment_type: string | null; state: string | null; city: string | null; order_value: unknown; cost: unknown; ndr_attempts: number; matched: boolean }[]
  >(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT awb, order_ref, courier, status, raw_status, shipped_at, delivered_at, rto_at, payment_type, state, city, order_value, cost, ndr_attempts, matched
    FROM s ORDER BY shipped_at DESC, awb LIMIT ${options.limit} OFFSET ${options.offset ?? 0}`);
  return rows.map((row) => ({
    awb: row.awb,
    orderRef: row.order_ref,
    courier: row.courier,
    status: row.status,
    rawStatus: row.raw_status,
    pickedUp: row.shipped_at,
    deliveredAt: row.delivered_at,
    rtoAt: row.rto_at,
    paymentType: row.payment_type,
    state: row.state,
    city: row.city,
    orderValue: fOrNull(row.order_value),
    cost: fOrNull(row.cost),
    ndrAttempts: row.ndr_attempts,
    matched: row.matched,
  }));
}
