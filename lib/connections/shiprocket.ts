// Shiprocket, read through its public API (https://apidocs.shiprocket.in) with an API user's email and password. The app logs in for a token (valid
// about 10 days; each sync logs in again, so nothing is kept), lists the orders with their shipments, and lists the shipments now in NDR for the
// delivery address and the reason. What it says is written as a shipments report with the columns the shipments importer already reads, so a
// Shiprocket parcel lands in the same table, and feeds the same screens, as a Prozo one.
//
// Endpoints (all from Shiprocket's own docs): POST /v1/external/auth/login, GET /v1/external/orders (page, per_page, from, to),
// GET /v1/external/ndr/all (page, per_page). BUILT FROM THE DOCS, NOT YET PROVEN WITH A REAL ACCOUNT: the orders list in the docs does not show the
// delivery address, freight or COD charges, so those are left "not reported" (empty), never guessed.
import { courierAmount, courierCsv, courierMoment, type CourierRow } from "./courier-csv";
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

export const SHIPROCKET_BASE = "https://apiv2.shiprocket.in/v1/external";
const PER_PAGE = 100;
const MAX_PAGES = 300;
/** A parcel's status keeps changing for weeks (it is delivered, or returns, long after it was booked), so every sync reads the last two months again. */
const REREAD_DAYS = 60;
const FIRST_DAYS = 90;
const DAY = 86_400_000;

type SrShipment = { id?: number; courier?: string; awb?: string; pickup_scheduled_date?: string | null; delivered_date?: string | null; rto_delivered_date?: string | null };
export type SrOrder = {
  id?: number;
  channel_order_id?: string;
  status?: string;
  payment_method?: string;
  total?: string | number;
  created_at?: string;
  channel_created_at?: string;
  shipments?: SrShipment[];
};
export type SrNdr = { awb_code?: string; reason?: string; attempts?: number; customer_city?: string; customer_state?: string; customer_pincode?: string };
type Page<T> = { data?: T[]; meta?: { pagination?: { total_pages?: number } } };

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** One row per parcel (a shipment that has an AWB), in the importer's columns. An order that has no AWB yet isn't a parcel. NDR facts are added by AWB. */
export function shiprocketRows(orders: readonly SrOrder[], ndr: ReadonlyMap<string, SrNdr>): CourierRow[] {
  const rows: CourierRow[] = [];
  for (const order of orders) {
    const parcels = (order.shipments ?? []).filter((shipment) => typeof shipment.awb === "string" && shipment.awb.trim() !== "");
    const cod = order.payment_method?.toLowerCase() === "cod";
    for (const shipment of parcels) {
      const awb = shipment.awb!.trim();
      const stuck = ndr.get(awb);
      const rto = courierMoment(shipment.rto_delivered_date);
      rows.push({
        "AWB Number": awb,
        "Order ID": order.channel_order_id,
        Courier: shipment.courier || null,
        "Shipment Status": order.status,
        "Order Date": courierMoment(order.channel_created_at) || courierMoment(order.created_at),
        "Pickup Date": courierMoment(shipment.pickup_scheduled_date),
        "Delivered Date": courierMoment(shipment.delivered_date),
        "RTO Delivered Date": rto,
        "Payment Mode": order.payment_method || null,
        // An order split over several parcels doesn't say which parcel carries how much of the cash, so the amount is only given when the order is one parcel.
        "COD Amount": cod && parcels.length === 1 ? courierAmount(order.total) : "",
        "Order Value": parcels.length === 1 ? courierAmount(order.total) : "",
        "Delivery State": stuck?.customer_state,
        "Delivery City": stuck?.customer_city,
        "Delivery Pincode": stuck?.customer_pincode,
        "NDR Attempts": typeof stuck?.attempts === "number" ? stuck.attempts : "",
        "NDR Reason": stuck?.reason,
      });
    }
  }
  return rows;
}

export function createShiprocketConnector(http: Http = realHttp): Connector {
  const login = async (keys: Record<string, string>, account: string): Promise<string> => {
    const body = (await requestJson(`${SHIPROCKET_BASE}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: account, password: keys.password }) }, http, keys, "Shiprocket")) as { token?: unknown };
    if (typeof body.token !== "string" || body.token === "") throw new ConnectorError("Shiprocket answered the login, but without a token. Check the email and password are those of an API user (Settings, API in Shiprocket).", true);
    return body.token;
  };

  const getPages = async <T>(path: string, token: string, keys: Record<string, string>): Promise<T[]> => {
    const all: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const url = `${SHIPROCKET_BASE}${path}${path.includes("?") ? "&" : "?"}page=${page}&per_page=${PER_PAGE}`;
      const body = (await requestJson(url, { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } }, http, keys, "Shiprocket")) as Page<T>;
      all.push(...(body.data ?? []));
      const last = body.meta?.pagination?.total_pages ?? page;
      if (page >= last || (body.data ?? []).length === 0) return all;
    }
    throw new ConnectorError("Shiprocket returned more pages than one sync reads. Import the older parcels from a file, then sync again.");
  };

  return {
    source: "shiprocket",

    async verify(keys, account): Promise<VerifyResult> {
      try {
        await login(keys, account);
        return { ok: true, detail: "Shiprocket accepted the login." };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Shiprocket couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, account, cursor, now } = context;
      const token = await login(keys, account);
      const first = !cursor.shipments;
      const from = dayOf(new Date(now.getTime() - (first ? FIRST_DAYS : REREAD_DAYS) * DAY));
      const orders = await getPages<SrOrder>(`/orders?sort=ASC&sort_by=id&from=${from}&to=${dayOf(now)}`, token, keys);

      // Where the parcel is going and why delivery failed is only on the NDR list. It is a bonus: if Shiprocket won't give it, the parcels still go through.
      const ndr = new Map<string, SrNdr>();
      try {
        for (const entry of await getPages<SrNdr>(`/ndr/all?from=${from}&to=${dayOf(now)}`, token, keys)) if (entry.awb_code) ndr.set(entry.awb_code.trim(), entry);
      } catch {
        // The orders were read with this token, so it is good; the NDR list is optional.
      }

      const { csv, rows } = courierCsv(shiprocketRows(orders, ndr));
      return [{ report: "shipments", source: "shiprocket", reportType: "shipments", label: "shipments", csv, rows, cursor: dayOf(now) }];
    },
  };
}

export const shiprocketConnector = createShiprocketConnector();
