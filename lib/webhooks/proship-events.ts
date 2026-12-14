// What a Proship tracking event says, as a change to one parcel. Pure: it reads the payload and decides, the database part is in apply-proship.ts.
// An event whose status we don't know, a reverse (customer return) pickup, or a payload with no waybill changes nothing; the call itself is still kept.
import type { ShipmentStatus } from "@/generated/prisma/client";

export type ProshipChange = {
  awb: string;
  courier: string | null;
  orderRef: string | null;
  paymentType: "cod" | "prepaid" | null;
  orderValue: number | null;
  /** Proship's own status code and its description, kept as the raw status. */
  rawStatus: string;
  eventType: string;
  eventAt: Date;
  status: ShipmentStatus;
  isNdr: boolean;
  ndrReason: string | null;
  isRto: boolean;
  rtoDelivered: boolean;
  delivered: boolean;
  /** Pickup done: the day the parcel counts in. */
  pickedUp: boolean;
};

const STATUS: Record<string, { status: ShipmentStatus; type: string }> = {
  ORDER_PLACED: { status: "shipped", type: "shipped" },
  PICKUP_PENDING: { status: "shipped", type: "shipped" },
  PICKUP_FAILED: { status: "shipped", type: "shipped" },
  OUT_FOR_PICKUP: { status: "shipped", type: "shipped" },
  PICKED_UP: { status: "in_transit", type: "picked_up" },
  INTRANSIT: { status: "in_transit", type: "in_transit" },
  OUT_FOR_DELIVERY: { status: "in_transit", type: "out_for_delivery" },
  NOT_SERVICEABLE: { status: "in_transit", type: "in_transit" },
  FAILED_DELIVERY: { status: "ndr", type: "ndr" },
  DELIVERED: { status: "delivered", type: "delivered" },
  CANCELLED_ORDER: { status: "cancelled", type: "cancelled" },
  RTO_REQUESTED: { status: "rto", type: "rto" },
  RTO: { status: "rto", type: "rto" },
  RTO_OUT_FOR_DELIVERY: { status: "rto", type: "rto" },
  RTO_FAILED: { status: "rto", type: "rto" },
  RTO_DELIVERED: { status: "rto", type: "rto_delivered" },
  LOST: { status: "lost", type: "lost" },
};

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

export function parseProshipEvent(body: string): ProshipChange | null {
  let o: unknown;
  try {
    o = JSON.parse(body);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object") return null;
  const p = o as Record<string, unknown>;
  const awb =
    typeof p.waybill === "string" || typeof p.waybill === "number"
      ? String(p.waybill).trim()
      : "";
  const code = text(p.orderStatusEnum)?.toUpperCase();
  if (!awb || awb.length > 60 || !code || p.isRvp === true) return null;
  // Any other step of the way back (RTO_INTRANSIT and the like) is still a return in progress.
  const known = STATUS[code] ?? (code.startsWith("RTO_") ? { status: "rto" as const, type: "rto" } : undefined);
  if (!known) return null;
  const at = new Date(String(p.timestamp ?? p.creationDate ?? ""));
  if (Number.isNaN(at.getTime())) return null;
  const mode = text(p.paymentMode)?.toLowerCase();
  const value =
    typeof p.invoiceValue === "number" && Number.isFinite(p.invoiceValue)
      ? p.invoiceValue
      : null;
  return {
    awb,
    courier: text(p.courierPartnerName),
    orderRef: text(p.reference),
    paymentType: mode === "cod" ? "cod" : mode === "prepaid" ? "prepaid" : null,
    orderValue: value,
    rawStatus: text(p.orderStatusDescription) ?? code,
    eventType: known.type,
    eventAt: at,
    status: known.status,
    isNdr: known.status === "ndr",
    ndrReason:
      known.status === "ndr"
        ? (text(p.remark) ?? text(p.ndrStatusDescription))
        : null,
    isRto: known.status === "rto",
    rtoDelivered: code === "RTO_DELIVERED",
    delivered: code === "DELIVERED",
    pickedUp: code === "PICKED_UP",
  };
}
