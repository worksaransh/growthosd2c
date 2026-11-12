// Sample Prozo shipments report for the same made-up shop as shopify.ts: a parcel for each order that went out (and a few
// cancelled ones), with couriers, delivery times, failed delivery attempts, returns to origin, what each courier charged,
// and the cash collected on delivery and paid back. Everything is invented; the file is named SAMPLE-... so the app can
// tell it from a real one. The figures are worked out here from the generated parcels, independently of the importer.
import { toCsv } from "./csv";
import { makeRng } from "./rng";
import { DEFAULT_SAMPLE, type SampleConfig, type SampleOrder } from "./shopify";
import { addDays, fixed2, istDay, istInstant, money, weekday } from "./time";

export type SampleShipmentStatus = "shipped" | "in_transit" | "ndr" | "delivered" | "rto" | "cancelled" | "lost";

export type SampleShipment = {
  awb: string;
  orderRef: string;
  courier: string;
  status: SampleShipmentStatus;
  /** The courier's own words for the status, as the report prints them. */
  rawStatus: string;
  orderDate: Date;
  shippedAt: Date;
  deliveredAt: Date | null;
  rtoAt: Date | null;
  rtoDeliveredAt: Date | null;
  paymentType: "cod" | "prepaid";
  codAmount: number;
  orderValue: number;
  freight: number;
  codFee: number | null;
  rtoCost: number | null;
  otherCharges: number | null;
  total: number;
  state: string;
  city: string;
  pincode: string;
  zone: string;
  ndrAttempts: number;
  ndrReason: string | null;
  warehouse: string;
  /** The day the courier paid the collected cash back, as an ISO date; null while it is still owed. */
  remittedOn: string | null;
  remittanceRef: string | null;
};

const COURIERS = [
  { item: { name: "Delhivery", prefix: "DLV" }, weight: 38 },
  { item: { name: "Bluedart", prefix: "BLD" }, weight: 20 },
  { item: { name: "Xpressbees", prefix: "XPB" }, weight: 22 },
  { item: { name: "Ecom Express", prefix: "ECM" }, weight: 12 },
  { item: { name: "DTDC", prefix: "DTD" }, weight: 8 },
];

const METRO = new Set(["Maharashtra", "Delhi", "Karnataka", "Telangana", "Tamil Nadu", "West Bengal"]);
const NORTH_EAST = new Set(["Assam"]);
const zoneOf = (state: string) => (METRO.has(state) ? "Metro" : NORTH_EAST.has(state) ? "North East" : "Rest of India");

const NDR_REASONS = ["Customer not available", "Address incomplete", "Customer refused to accept", "Phone not reachable", "Out of delivery area"];
const WAREHOUSE = "Prozo Bhiwandi";

/** The courier pays cash collected on delivery back in batches, on Tuesdays and Fridays, a few days after the parcel arrives. */
function remittanceDay(deliveredOn: string): string {
  let day = addDays(deliveredOn, 4);
  while (![2, 5].includes(weekday(day))) day = addDays(day, 1);
  return day;
}

export type ShipmentSample = { shipments: SampleShipment[]; asOf: Date };

/** When the report was downloaded: parcels still on their way at that moment show as such. */
export const reportDate = (config: SampleConfig = DEFAULT_SAMPLE): string => addDays(config.endDate, 4);

export function generateShipments(orders: readonly SampleOrder[], config: SampleConfig = DEFAULT_SAMPLE): ShipmentSample {
  const rng = makeRng(config.seed + 13);
  const asOf = istInstant(reportDate(config), 23, 59, 59);
  const shipments: SampleShipment[] = [];

  for (const order of orders) {
    // Orders cancelled before dispatch mostly have no parcel at all; a few were already booked with a courier.
    if (order.cancelledAt && !rng.chance(0.4)) continue;

    const city = order.customer.city;
    const zone = zoneOf(city.state);
    const courier = rng.weighted(COURIERS);
    const awb = `${courier.prefix}${String(30_000_000_000 + order.number * 7919 + rng.int(0, 99))}`;
    const orderDay = istDay(order.createdAt);
    const pickupDay = addDays(orderDay, rng.int(0, 2));
    const shippedAt = istInstant(pickupDay, rng.int(14, 19), rng.int(0, 59), 0);
    const cod = order.paymentType === "cod";
    const orderValue = order.total;

    const freight = money((zone === "Metro" ? 52 : zone === "North East" ? 95 : 68) + rng.int(-6, 8));
    const codFee = cod ? money(Math.max(25, orderValue * 0.02)) : null;
    const otherCharges = rng.chance(0.15) ? money(rng.int(3, 9)) : null;

    const base: Omit<SampleShipment, "status" | "rawStatus" | "deliveredAt" | "rtoAt" | "rtoDeliveredAt" | "rtoCost" | "total" | "ndrAttempts" | "ndrReason" | "remittedOn" | "remittanceRef"> = {
      awb, orderRef: `#${order.number}`, courier: courier.name, orderDate: order.createdAt, shippedAt,
      paymentType: order.paymentType, codAmount: cod ? orderValue : 0, orderValue, freight, codFee, otherCharges,
      state: city.state, city: city.city, pincode: String(city.pincode), zone, warehouse: WAREHOUSE,
    };
    const totalOf = (rtoCost: number | null) => money(freight + (codFee ?? 0) + (rtoCost ?? 0) + (otherCharges ?? 0));
    const blank = { deliveredAt: null, rtoAt: null, rtoDeliveredAt: null, rtoCost: null, ndrAttempts: 0, ndrReason: null, remittedOn: null, remittanceRef: null };

    if (order.cancelledAt) {
      // A booking cancelled before pickup is not charged.
      shipments.push({ ...base, ...blank, status: "cancelled", rawStatus: "Cancelled", freight: 0, codFee: null, otherCharges: null, total: 0 });
      continue;
    }

    // What happened to the parcel: delivered, returned to origin, or (rarely) lost.
    const roll = rng.next();
    const rtoChance = cod ? 0.17 : 0.025;
    const lostChance = 0.006;
    const outcome = roll < lostChance ? "lost" : roll < lostChance + rtoChance ? "rto" : "delivered";
    const ndrChance = outcome === "rto" ? 0.8 : cod ? 0.3 : 0.1;
    const ndrAttempts = rng.chance(ndrChance) ? rng.int(1, 3) : 0;
    const ndrReason = ndrAttempts > 0 ? rng.pick(NDR_REASONS) : null;
    const travelDays = (zone === "Metro" ? rng.int(2, 4) : zone === "North East" ? rng.int(6, 9) : rng.int(3, 6)) + ndrAttempts * rng.int(1, 2);

    if (outcome === "lost") {
      shipments.push({ ...base, ...blank, status: "lost", rawStatus: "Lost In Transit", total: totalOf(null), ndrAttempts, ndrReason });
      continue;
    }

    if (outcome === "delivered") {
      const deliveredDay = addDays(pickupDay, travelDays);
      const deliveredAt = istInstant(deliveredDay, rng.int(10, 20), rng.int(0, 59), 0);
      if (deliveredAt > asOf) {
        // Still on its way when the report was downloaded.
        const stage = rng.pick(["In Transit", "Out For Delivery", "In Transit", "Reached Destination Hub"] as const);
        shipments.push({ ...base, ...blank, status: "in_transit", rawStatus: stage, total: totalOf(null), ndrAttempts: 0, ndrReason: null });
        continue;
      }
      const remitDay = cod ? remittanceDay(deliveredDay) : null;
      const remitted = remitDay !== null && istInstant(remitDay, 12) <= asOf;
      shipments.push({
        ...base, ...blank, status: "delivered", rawStatus: "Delivered", deliveredAt, total: totalOf(null), ndrAttempts, ndrReason,
        remittedOn: remitted ? remitDay : null, remittanceRef: remitted ? `PZUTR${remitDay!.replaceAll("-", "")}` : null,
      });
      continue;
    }

    // Returned to origin: the courier gave up (or the buyer refused), and the parcel came back.
    const rtoDay = addDays(pickupDay, Math.max(2, travelDays - 1) + rng.int(0, 2));
    const rtoAt = istInstant(rtoDay, rng.int(9, 18), rng.int(0, 59), 0);
    const rtoCost = money(freight * 0.9);
    if (rtoAt > asOf) {
      shipments.push({ ...base, ...blank, status: "ndr", rawStatus: "Undelivered - Attempt Failed", total: totalOf(null), ndrAttempts: Math.max(1, ndrAttempts), ndrReason: ndrReason ?? rng.pick(NDR_REASONS) });
      continue;
    }
    const backDay = addDays(rtoDay, rng.int(4, 9));
    const rtoDeliveredAt = istInstant(backDay, rng.int(10, 18), rng.int(0, 59), 0);
    const arrived = rtoDeliveredAt <= asOf;
    shipments.push({
      ...base, ...blank, status: "rto", rawStatus: arrived ? "RTO Delivered" : "RTO In Transit", rtoAt, rtoDeliveredAt: arrived ? rtoDeliveredAt : null,
      rtoCost, total: totalOf(rtoCost), ndrAttempts: Math.max(1, ndrAttempts), ndrReason: ndrReason ?? rng.pick(NDR_REASONS),
    });
  }
  return { shipments, asOf };
}

// ── The file ───────────────────────────────────────────────────────────────────────────────────

export const PROZO_HEADERS = [
  "Order ID", "AWB Number", "Courier Partner", "Shipment Status", "Order Date", "Pickup Date", "Delivered Date", "RTO Initiated Date", "RTO Delivered Date",
  "Payment Mode", "COD Amount", "Order Value", "Freight Charges", "COD Charges", "RTO Charges", "Other Charges", "Total Charges", "Delivery State", "Delivery City",
  "Delivery Pincode", "Zone", "NDR Attempts", "NDR Reason", "Warehouse", "COD Remittance Date", "COD Remittance UTR",
] as const;

/** "2026-10-05 15:30:00", in India time, the way the report prints a moment. */
function stamp(date: Date | null): string {
  if (!date) return "";
  const local = new Date(date.getTime() + 330 * 60_000).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 19)}`;
}

export function prozoCsv(shipments: readonly SampleShipment[]): string {
  const rows = shipments.map((s) => [
    s.orderRef.replace("#", ""), s.awb, s.courier, s.rawStatus, stamp(s.orderDate), stamp(s.shippedAt), stamp(s.deliveredAt), stamp(s.rtoAt), stamp(s.rtoDeliveredAt),
    s.paymentType === "cod" ? "COD" : "Prepaid", s.paymentType === "cod" ? fixed2(s.codAmount) : "", fixed2(s.orderValue), fixed2(s.freight),
    s.codFee === null ? "" : fixed2(s.codFee), s.rtoCost === null ? "" : fixed2(s.rtoCost), s.otherCharges === null ? "" : fixed2(s.otherCharges), fixed2(s.total),
    s.state, s.city, s.pincode, s.zone, s.ndrAttempts, s.ndrReason ?? "", s.warehouse, s.remittedOn ?? "", s.remittanceRef ?? "",
  ]);
  return toCsv(PROZO_HEADERS, rows);
}

// ── The figures the importer and dashboards must reproduce ─────────────────────────────────────

export type ShipmentTruth = {
  shipments: number;
  delivered: number;
  rto: number;
  ndr: number;
  inTransit: number;
  cancelled: number;
  lost: number;
  /** Parcels with at least one failed delivery attempt, or currently in NDR. */
  ndrShipments: number;
  /** Of those, how they ended. */
  ndrDelivered: number;
  ndrRto: number;
  ndrOpen: number;
  /** Mean days from pickup to delivery, over delivered parcels. */
  avgDeliveryDays: number | null;
  cost: number;
  rtoCost: number;
  /** Cash collected on delivery, and how much of it has been paid back. */
  codCollected: number;
  codRemitted: number;
  codPending: number;
  byCourier: Record<string, { shipments: number; delivered: number; rto: number; cost: number }>;
  byState: Record<string, { shipments: number; delivered: number; rto: number }>;
};

/** The figures for parcels picked up from `from` to `to` (India days, both included), by the rules in docs/metric-definitions.md. */
export function shipmentsTruth(shipments: readonly SampleShipment[], from: string, to: string): ShipmentTruth {
  const inRange = shipments.filter((s) => {
    const day = istDay(s.shippedAt);
    return day >= from && day <= to;
  });
  const count = (status: SampleShipmentStatus) => inRange.filter((s) => s.status === status).length;
  const ndrSet = inRange.filter((s) => s.ndrAttempts > 0 || s.status === "ndr");
  const delivered = inRange.filter((s) => s.status === "delivered");
  const timed = delivered.filter((s) => s.deliveredAt);
  const cod = delivered.filter((s) => s.paymentType === "cod");

  const truth: ShipmentTruth = {
    shipments: inRange.length,
    delivered: delivered.length,
    rto: count("rto"),
    ndr: count("ndr"),
    inTransit: count("in_transit") + count("shipped"),
    cancelled: count("cancelled"),
    lost: count("lost"),
    ndrShipments: ndrSet.length,
    ndrDelivered: ndrSet.filter((s) => s.status === "delivered").length,
    ndrRto: ndrSet.filter((s) => s.status === "rto").length,
    ndrOpen: ndrSet.filter((s) => s.status === "ndr" || s.status === "in_transit" || s.status === "shipped").length,
    avgDeliveryDays: timed.length === 0 ? null : timed.reduce((sum, s) => sum + (s.deliveredAt!.getTime() - s.shippedAt.getTime()) / 86_400_000, 0) / timed.length,
    cost: money(inRange.reduce((sum, s) => sum + s.total, 0)),
    rtoCost: money(inRange.filter((s) => s.status === "rto").reduce((sum, s) => sum + s.total, 0)),
    codCollected: money(cod.reduce((sum, s) => sum + s.codAmount, 0)),
    codRemitted: money(cod.filter((s) => s.remittedOn).reduce((sum, s) => sum + s.codAmount, 0)),
    codPending: 0,
    byCourier: {},
    byState: {},
  };
  truth.codPending = money(truth.codCollected - truth.codRemitted);
  for (const s of inRange) {
    const courier = (truth.byCourier[s.courier] ??= { shipments: 0, delivered: 0, rto: 0, cost: 0 });
    courier.shipments += 1;
    if (s.status === "delivered") courier.delivered += 1;
    if (s.status === "rto") courier.rto += 1;
    courier.cost = money(courier.cost + s.total);
    const state = (truth.byState[s.state] ??= { shipments: 0, delivered: 0, rto: 0 });
    state.shipments += 1;
    if (s.status === "delivered") state.delivered += 1;
    if (s.status === "rto") state.rto += 1;
  }
  return truth;
}
