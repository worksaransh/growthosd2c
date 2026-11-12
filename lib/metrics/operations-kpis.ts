// Turns shipment figures into the tiles the Operations screens show: the value, the figure for the comparison period, and how
// far each can be trusted. A rate is only worked out over parcels whose journey has ended, so a period whose parcels are
// mostly still on their way has few of them to work it out from; the screens say so.
import type { DataStatus } from "@/lib/data-status";
import { costPerShipment, deliveryRate, ndrRate, rtoRate, shippingCostShare } from "./formulas";
import { comparable, type Coverage, type KpiItem } from "./kpis";
import type { ShipmentSummary } from "./operations";

type Base = Omit<KpiItem, "value" | "previous" | "status">;
type Inputs = { current: ShipmentSummary; previous: ShipmentSummary; covered: Coverage; previousCovered: Coverage };

const up = "higher_is_better" as const;
const down = "lower_is_better" as const;
const neutral = "neutral" as const;

const NO_SHIPMENTS = "No shipments in this period";
const NOT_ENOUGH = "No parcel has finished its journey yet";
const NO_CHARGES = "The imported reports carry no shipping charges";

/** One tile: absent when no shipments cover the period, "partial" when they cover only some of it. */
function tile(base: Base, value: number | null, previous: number | null, inputs: Inputs, exact: DataStatus, whyNull = NOT_ENOUGH): KpiItem {
  if (inputs.covered === "none") return { ...base, value: null, previous: null, status: "missing", reason: NO_SHIPMENTS };
  return {
    ...base,
    value,
    previous: comparable(inputs.covered, inputs.previousCovered) ? previous : null,
    status: inputs.covered === "complete" ? exact : "partial",
    reason: value === null ? whyNull : undefined,
  };
}

/** The tiles for the five Operations screens and the Overview's RTO tile, by key. */
export function shipmentTiles(inputs: Inputs): Record<string, KpiItem> {
  const { current: c, previous: p } = inputs;
  const t = (base: Base, value: number | null, previous: number | null, exact: DataStatus, whyNull?: string) => tile(base, value, previous, inputs, exact, whyNull);
  // Charges are only known for the parcels whose report carried one: say so rather than pass a short total off as the whole.
  const costKnown: DataStatus = c.shipmentsWithCost === c.shipments ? "actual" : "partial";
  const stillOnTheWay = (s: ShipmentSummary) => s.inTransit + s.ndr;
  const reachedEnd = (s: ShipmentSummary) => s.delivered + s.rto;
  const ratioOrNull = (s: ShipmentSummary, pick: (s: ShipmentSummary) => number | null) => pick(s);
  const codPending = (s: ShipmentSummary) => Math.round((s.codCollected - s.codRemitted) * 100) / 100;

  return {
    shipments: t({ key: "shipments", label: "Shipments picked up", unit: "integer", polarity: neutral, href: "/operations/shipping" }, c.shipments, p.shipments, "actual"),
    delivered: t({ key: "delivered", label: "Delivered", unit: "integer", polarity: up, href: "/operations/delivery" }, c.delivered, p.delivered, "actual"),
    delivery_rate: t({ key: "delivery_rate", label: "Delivery rate", unit: "percent", polarity: up, href: "/operations/delivery" }, ratioOrNull(c, (s) => deliveryRate(s.delivered, s.rto)), ratioOrNull(p, (s) => deliveryRate(s.delivered, s.rto)), "calculated"),
    rto: t({ key: "rto", label: "Returned to origin", unit: "integer", polarity: down, href: "/operations/rto" }, c.rto, p.rto, "actual"),
    rto_rate: t({ key: "rto_rate", label: "RTO rate", unit: "percent", polarity: down, href: "/operations/rto" }, rtoRate(c.rto, c.delivered), rtoRate(p.rto, p.delivered), "calculated"),
    ndr_rate: t({ key: "ndr_rate", label: "Failed-delivery rate (NDR)", unit: "percent", polarity: down, href: "/operations/ndr" }, ndrRate(c.ndrShipments, c.shipments, c.cancelled), ndrRate(p.ndrShipments, p.shipments, p.cancelled), "calculated"),
    ndr_shipments: t({ key: "ndr_shipments", label: "Parcels with a failed attempt", unit: "integer", polarity: down, href: "/operations/ndr" }, c.ndrShipments, p.ndrShipments, "actual"),
    still_on_the_way: t({ key: "still_on_the_way", label: "Still on the way", unit: "integer", polarity: neutral, href: "/operations/delivery" }, stillOnTheWay(c), stillOnTheWay(p), "actual"),
    journeys_ended: t({ key: "journeys_ended", label: "Journeys ended", unit: "integer", polarity: neutral, href: "/operations/delivery" }, reachedEnd(c), reachedEnd(p), "calculated"),
    avg_delivery_days: t({ key: "avg_delivery_days", label: "Average delivery time", unit: "days", polarity: down, href: "/operations/delivery" }, c.avgDeliveryDays, p.avgDeliveryDays, "calculated", "No delivered parcel has both a pickup and a delivery date"),
    median_delivery_days: t({ key: "median_delivery_days", label: "Median delivery time", unit: "days", polarity: down, href: "/operations/delivery" }, c.medianDeliveryDays, p.medianDeliveryDays, "calculated", "No delivered parcel has both a pickup and a delivery date"),
    ndr_delivered: t({ key: "ndr_delivered", label: "Failed once, then delivered", unit: "integer", polarity: up, href: "/operations/ndr" }, c.ndrDelivered, p.ndrDelivered, "actual"),
    ndr_rto: t({ key: "ndr_rto", label: "Failed, then returned to origin", unit: "integer", polarity: down, href: "/operations/ndr" }, c.ndrRto, p.ndrRto, "actual"),
    ndr_open: t({ key: "ndr_open", label: "Failed, still open", unit: "integer", polarity: down, href: "/operations/ndr" }, c.ndrOpen, p.ndrOpen, "actual"),
    shipping_cost: t({ key: "shipping_cost", label: "Shipping cost", unit: "inr", polarity: neutral, href: "/operations/shipping" }, c.shipmentsWithCost === 0 ? null : c.cost, p.shipmentsWithCost === 0 ? null : p.cost, costKnown, NO_CHARGES),
    cost_per_shipment: t({ key: "cost_per_shipment", label: "Cost per shipment", unit: "inr", polarity: down, href: "/operations/shipping" }, costPerShipment(c.cost, c.shipmentsWithCost), costPerShipment(p.cost, p.shipmentsWithCost), "calculated", NO_CHARGES),
    cost_share: t({ key: "cost_share", label: "Shipping cost as a share of order value", unit: "percent", polarity: down, href: "/operations/shipping" }, shippingCostShare(c.cost, c.valueWithCost), shippingCostShare(p.cost, p.valueWithCost), "calculated", NO_CHARGES),
    rto_cost: t({ key: "rto_cost", label: "Cost of returned parcels", unit: "inr", polarity: down, href: "/operations/rto" }, c.shipmentsWithCost === 0 ? null : c.rtoCost, p.shipmentsWithCost === 0 ? null : p.rtoCost, costKnown, NO_CHARGES),
    rto_value: t({ key: "rto_value", label: "Order value that came back", unit: "inr", polarity: down, href: "/operations/rto" }, c.rtoValue, p.rtoValue, "calculated"),
    cod_collected: t({ key: "cod_collected", label: "COD collected on delivery", unit: "inr", polarity: neutral, href: "/operations/delivery" }, c.codCollected, p.codCollected, "calculated"),
    cod_remitted: t({ key: "cod_remitted", label: "COD paid back to you", unit: "inr", polarity: neutral, href: "/operations/delivery" }, c.codRemitted, p.codRemitted, "calculated"),
    cod_pending: t({ key: "cod_pending", label: "COD still owed to you", unit: "inr", polarity: neutral, href: "/operations/delivery" }, codPending(c), codPending(p), "calculated"),
  };
}
