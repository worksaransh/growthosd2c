// What the NDR screen needs beyond the raw reasons: the courier's free text folded into a few plain groups (so "Customer Refused To Accept - rSyn" and
// "CONSIGNEE REFUSED TO ACCEPT" count together), the same failed-delivery parcels cut by courier, payment type and state, and the parcels still open
// that someone should chase today. A "failed delivery" is any parcel with a failed attempt or an NDR status, as everywhere else in operations.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { COMPANY_SQL } from "./courier-service";
import { NDR, SHIPMENTS, ndrReasons, type NdrReasonRow } from "./operations";
import type { Window } from "./period";

export const REASON_GROUPS = ["Refused the parcel", "Not available", "Wants it later", "Address problem", "Not attempted", "Cancelled on verification", "Payment problem", "No reason given", "Other"] as const;
export type ReasonGroup = (typeof REASON_GROUPS)[number];

// Order matters: the first pattern that matches wins, so "refused" is checked before the looser "not available".
const PATTERNS: [RegExp, ReasonGroup][] = [
  [/code verified cancellation|otp|cancel(l)?ed (by|on) (customer|consignee)|order cancel/, "Cancelled on verification"],
  [/refus|reject|not interested|did not order|didn.?t order|doesn.?t want|not required|denied/, "Refused the parcel"],
  [/future|resched|re-sched|later|postpone|hold|festival|out of (station|town)/, "Wants it later"],
  [/address|pin ?code|pincode|incomplete|incorrect|wrong|landmark|not found|unable to locate|no such/, "Address problem"],
  [/not available|unavailable|not reachable|unreachable|not respond|no response|not pick|door.*(lock|close)|closed|not at home|no one|not home|premises|switched off/, "Not available"],
  [/not attempt|attempt(ed)? not|not able to attempt|could not (be )?(attempt|deliver)|cant deliver|can.?t deliver|disruption|weather/, "Not attempted"],
  [/payment|cash|cod |amount|money|funds/, "Payment problem"],
];

export function reasonGroup(raw: string | null | undefined): ReasonGroup {
  const text = (raw ?? "").toLowerCase().replace(/-\s*rsyn\b/g, "").trim();
  if (text === "" || text === "no reason given") return "No reason given";
  for (const [pattern, group] of PATTERNS) if (pattern.test(text)) return group;
  return "Other";
}

export type GroupRow = { group: ReasonGroup; shipments: number; delivered: number; rto: number; open: number };

/** The raw reasons folded into the plain groups, biggest first, with the totals added up (no parcel is counted twice: each has one reason). */
export function foldReasons(rows: readonly NdrReasonRow[]): GroupRow[] {
  const out = new Map<ReasonGroup, GroupRow>();
  for (const r of rows) {
    const group = reasonGroup(r.reason);
    const row = out.get(group) ?? { group, shipments: 0, delivered: 0, rto: 0, open: 0 };
    row.shipments += r.shipments;
    row.delivered += r.delivered;
    row.rto += r.rto;
    row.open += r.open;
    out.set(group, row);
  }
  return [...out.values()].sort((a, b) => b.shipments - a.shipments);
}

export async function ndrReasonGroups(businessId: string, w: Window): Promise<GroupRow[]> {
  return foldReasons(await ndrReasons(businessId, w));
}

export type CutRow = { key: string; parcels: number; withNdr: number; ndrRto: number; returned: number };
const CUTS = {
  courier: Prisma.raw(COMPANY_SQL),
  payment: Prisma.raw("COALESCE(UPPER(payment_type), 'Not stated')"),
  state: Prisma.raw("COALESCE(NULLIF(TRIM(state), ''), 'Not stated')"),
} as const;

/** Every parcel of the period cut by courier, payment type or state: how many had a failed delivery, how many of those were then returned, and all returns. */
export async function ndrCut(businessId: string, w: Window, by: keyof typeof CUTS, limit = 12): Promise<CutRow[]> {
  const rows = await db.$queryRaw<{ key: string; parcels: number; withNdr: number; ndrRto: number; returned: number }[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT ${CUTS[by]} AS key, COUNT(*)::int AS parcels, COUNT(*) FILTER (WHERE ${NDR})::int AS "withNdr",
           COUNT(*) FILTER (WHERE ${NDR} AND status = 'rto')::int AS "ndrRto", COUNT(*) FILTER (WHERE status = 'rto')::int AS returned
    FROM s GROUP BY 1 HAVING COUNT(*) >= 5 ORDER BY COUNT(*) FILTER (WHERE ${NDR}) DESC, 1 LIMIT ${limit}`);
  return rows;
}

export type OpenNdr = { awb: string; orderRef: string | null; courier: string; status: string; reason: string; group: ReasonGroup; attempts: number; days: number; city: string | null; state: string | null; paymentType: string | null; value: number | null };

/** Parcels with a failed delivery that are still moving or waiting, the longest-waiting first: the ones to call or re-attempt today. */
export async function openNdrQueue(businessId: string, w: Window, limit = 25): Promise<OpenNdr[]> {
  const rows = await db.$queryRaw<{ awb: string; order_ref: string | null; courier: string; status: string; ndr_reason: string | null; ndr_attempts: number; days: number; city: string | null; state: string | null; payment_type: string | null; order_value: unknown }[]>(Prisma.sql`
    WITH ${SHIPMENTS(businessId, w)}
    SELECT awb, order_ref, courier, status, ndr_reason, ndr_attempts, FLOOR(EXTRACT(EPOCH FROM (NOW() - shipped_at)) / 86400)::int AS days, city, state, payment_type, order_value
    FROM s WHERE ${NDR} AND status IN ('ndr', 'shipped', 'in_transit') ORDER BY ndr_attempts DESC, shipped_at ASC LIMIT ${limit}`);
  return rows.map((r) => ({
    awb: r.awb, orderRef: r.order_ref, courier: r.courier, status: r.status, reason: r.ndr_reason?.trim() || "No reason given", group: reasonGroup(r.ndr_reason),
    attempts: r.ndr_attempts, days: r.days, city: r.city, state: r.state, paymentType: r.payment_type, value: r.order_value === null || r.order_value === undefined ? null : Number(r.order_value),
  }));
}
