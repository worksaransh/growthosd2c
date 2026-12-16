import { addDays } from "@/lib/date-range";
import { db } from "@/lib/db";
import { windowOf } from "@/lib/metrics/period";
import { backtest, fit, score, type Backtest, type Parcel, type Score } from "@/lib/metrics/rto-risk";

export type RiskyOrder = { id: string; orderNumber: string; orderDate: Date; total: number; pincode: string | null; state: string | null; score: Score };
export type RtoRiskData = { parcels: number; returned: number; backtest: Backtest; orders: RiskyOrder[]; ordersScored: number };

const typeOf = (value: string | null): Parcel["paymentType"] => {
  const text = (value ?? "").toLowerCase();
  return text === "cod" ? "cod" : text === "prepaid" ? "prepaid" : null;
};

/** The delivered and returned parcels of a brand (in-transit ones have no outcome yet). */
export async function loadParcels(businessId: string): Promise<Parcel[]> {
  const shipments = await db.shipment.findMany({
    where: { businessId, status: { in: ["delivered", "rto"] } },
    select: { pincode: true, state: true, paymentType: true, status: true, shippedAt: true },
    take: 200_000,
  });
  return shipments.map((row) => ({ pincode: row.pincode, state: row.state, paymentType: typeOf(row.paymentType), returned: row.status === "rto", at: row.shippedAt }));
}

/** Delivered and returned parcels (in-transit ones have no outcome yet), the model's measured accuracy, and the recent cash-on-delivery orders by risk. */
export async function loadRtoRisk(businessId: string, timeZone: string, today: string, days = 14, top = 30): Promise<RtoRiskData> {
  const parcels = await loadParcels(businessId);
  const model = fit(parcels);
  const window = windowOf({ from: addDays(today, -(days - 1)), to: today }, timeZone);
  const recent = await db.order.findMany({
    where: { businessId, cancelledAt: null, paymentType: "cod", orderDate: { gte: window.start, lt: window.end } },
    select: { id: true, orderNumber: true, orderDate: true, total: true, shippingPincode: true, shippingState: true },
    take: 5000,
  });
  const scored = recent
    .map((order): RiskyOrder | null => {
      const s = score(model, { pincode: order.shippingPincode, state: order.shippingState, paymentType: "cod" });
      return s ? { id: order.id, orderNumber: order.orderNumber, orderDate: order.orderDate, total: Number(order.total), pincode: order.shippingPincode, state: order.shippingState, score: s } : null;
    })
    .filter((row): row is RiskyOrder => row !== null)
    .sort((a, b) => b.score.percent - a.score.percent);
  return { parcels: parcels.length, returned: parcels.filter((parcel) => parcel.returned).length, backtest: backtest(parcels), orders: scored.slice(0, top), ordersScored: scored.length };
}
