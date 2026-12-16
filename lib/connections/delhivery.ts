// Delhivery, read through its Express tracking API (https://delhivery-express-api-doc.readme.io) with the API token Delhivery gives a client. Delhivery has
// no "list my parcels" call: a parcel can only be asked about by its waybill (AWB), up to 750 requests per 5 minutes per IP. So the app asks about the
// parcels it already knows of (its open parcels, and the tracking numbers on the brand's recent Shopify orders that it has no parcel for) and writes the
// answers as a shipments report in the columns the shipments importer already reads.
//
// Endpoint (from Delhivery's docs): GET https://track.delhivery.com/api/v1/packages/json/?waybill=<a,b,c>&token=<token>, answering { ShipmentData: [{ Shipment }] }.
// The docs show the token as a query parameter, and the NDR endpoints show it as `Authorization: Token <token>`; both are sent. BUILT FROM THE DOCS,
// NOT YET PROVEN WITH A REAL TOKEN. Not read, because the docs don't say how: freight and COD charges (not on the tracking call) and failed delivery
// attempts (a "UD" status means "not delivered yet", not a failed attempt). Delhivery can also push each scan to an address of ours; that needs their
// team to set it up (5-6 working days) and is not built yet.
import { courierAmount, courierCsv, courierMoment, type CourierRow } from "./courier-csv";
import { realHttp, requestJson, type Http } from "./http";
import { type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

export const DELHIVERY_TRACK = "https://track.delhivery.com/api/v1/packages/json/";
/** Waybills per request. The docs don't give a limit; a modest batch keeps the address short and a failure small. */
export const BATCH = 50;
/** A sync asks about this many parcels at most, so a big backlog is worked through over several syncs, oldest answers first. */
export const MAX_PER_SYNC = 1500;

type Scan = { ScanDetail?: { ScanDateTime?: string; StatusDateTime?: string } };
export type DelhiveryShipment = {
  AWB?: string;
  ReferenceNo?: string;
  OrderType?: string;
  PickUpDate?: string;
  ReturnedDate?: string | null;
  CODAmount?: number | string;
  InvoiceAmount?: number | string;
  DispatchCount?: number;
  Status?: { Status?: string; StatusType?: string; StatusDateTime?: string; Instructions?: string };
  Consignee?: { City?: string; State?: string; PinCode?: number | string };
  Scans?: Scan[];
};
type Tracking = { ShipmentData?: { Shipment?: DelhiveryShipment }[]; Error?: string };

const paymentOf = (type: string | undefined): string | null => (type ? (/cod/i.test(type) ? "COD" : /pre.?paid/i.test(type) ? "Prepaid" : null) : null);

/** One row per parcel Delhivery answered for. */
export function delhiveryRows(shipments: readonly DelhiveryShipment[]): CourierRow[] {
  const rows: CourierRow[] = [];
  for (const shipment of shipments) {
    const awb = shipment.AWB?.toString().trim();
    if (!awb) continue;
    const status = shipment.Status;
    const type = (status?.StatusType ?? "").toUpperCase();
    const text = status?.Status ?? "";
    const when = courierMoment(status?.StatusDateTime);
    const delivered = type === "DL" || /^delivered$/i.test(text);
    const returned = type === "RT" || type === "RTO" || /^rto\b/i.test(text);
    const rtoDone = returned && /rto delivered|returned to origin|delivered to origin/i.test(`${status?.Instructions ?? ""} ${text}`);
    const firstScan = courierMoment(shipment.Scans?.[0]?.ScanDetail?.ScanDateTime ?? shipment.Scans?.[0]?.ScanDetail?.StatusDateTime);
    const cod = paymentOf(shipment.OrderType) === "COD";
    rows.push({
      "AWB Number": awb,
      "Order ID": shipment.ReferenceNo,
      Courier: "Delhivery",
      "Shipment Status": text,
      // The tracking call carries no order date: the first scan stands in when there is no pickup date, so the parcel still counts in a day.
      "Order Date": firstScan || when,
      "Pickup Date": courierMoment(shipment.PickUpDate),
      "Delivered Date": delivered ? when : "",
      "RTO Initiated Date": returned ? courierMoment(shipment.ReturnedDate) || when : "",
      "RTO Delivered Date": rtoDone ? when : "",
      "Payment Mode": paymentOf(shipment.OrderType),
      "COD Amount": cod ? courierAmount(shipment.CODAmount) : "",
      "Order Value": courierAmount(shipment.InvoiceAmount),
      "Delivery State": shipment.Consignee?.State,
      "Delivery City": shipment.Consignee?.City,
      "Delivery Pincode": shipment.Consignee?.PinCode,
      // How many times it went out for delivery; once delivered, every one but the last failed. Not said for a parcel still on its way (see the note above).
      "Total Delivery Attempts": delivered && typeof shipment.DispatchCount === "number" ? shipment.DispatchCount : "",
    });
  }
  return rows;
}

export function createDelhiveryConnector(http: Http = realHttp): Connector {
  const track = (waybills: readonly string[], keys: Record<string, string>) =>
    requestJson(`${DELHIVERY_TRACK}?waybill=${encodeURIComponent(waybills.join(","))}&token=${encodeURIComponent(keys.apiToken)}`, { headers: { Authorization: `Token ${keys.apiToken}`, "Content-Type": "application/json" } }, http, keys, "Delhivery") as Promise<Tracking>;

  return {
    source: "delhivery",

    async verify(keys): Promise<VerifyResult> {
      try {
        // Delhivery has no "who am I" call. Asking about a waybill that doesn't exist is answered (not refused) with a good token and refused (401/403) with a bad one.
        await track(["0000000000"], keys);
        return { ok: true, detail: "Delhivery accepted the token. (It can't say which account it belongs to.)" };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Delhivery couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, now } = context;
      const waybills = [...new Set((context.waybills ?? []).map((awb) => awb.trim()).filter(Boolean))].slice(0, MAX_PER_SYNC);
      const found: DelhiveryShipment[] = [];
      for (let i = 0; i < waybills.length; i += BATCH) {
        const body = await track(waybills.slice(i, i + BATCH), keys);
        for (const entry of body.ShipmentData ?? []) if (entry.Shipment) found.push(entry.Shipment);
      }
      const { csv, rows } = courierCsv(delhiveryRows(found));
      return [{ report: "shipments", source: "delhivery", reportType: "shipments", label: "tracking", csv, rows, cursor: now.toISOString().slice(0, 10) }];
    },
  };
}

export const delhiveryConnector = createDelhiveryConnector();
