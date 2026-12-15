// What a courier connector writes: the shipments report, with the column names the shipments importer already knows (see SHIPMENT_FIELDS in
// lib/imports/definitions/prozo-shipments.ts), so Shiprocket's and Delhivery's answers go through exactly the importer Prozo's report does.
import { toCsv } from "./csv";

export const COURIER_HEADERS = [
  "AWB Number",
  "Order ID",
  "Courier",
  "Shipment Status",
  "Order Date",
  "Pickup Date",
  "Delivered Date",
  "RTO Initiated Date",
  "RTO Delivered Date",
  "Payment Mode",
  "COD Amount",
  "Order Value",
  "Delivery State",
  "Delivery City",
  "Delivery Pincode",
  "Total Delivery Attempts",
  "NDR Attempts",
  "NDR Reason",
] as const;

export type CourierRow = Partial<Record<(typeof COURIER_HEADERS)[number], string | number | null>>;

export function courierCsv(rows: readonly CourierRow[]): { csv: string; rows: number } {
  const body = rows.map((row) => COURIER_HEADERS.map((header) => row[header] ?? ""));
  return { csv: toCsv(COURIER_HEADERS, body), rows: body.length };
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
const two = (value: string | number) => String(value).padStart(2, "0");

function clock(hour: string, minute: string, meridiem: string | undefined): string {
  let h = Number(hour);
  if (meridiem) h = (h % 12) + (meridiem.toUpperCase() === "PM" ? 12 : 0);
  return `${two(h)}:${minute}:00`;
}

/**
 * A courier's date as "YYYY-MM-DD HH:mm:ss" (no zone: the importer reads it in the brand's own, which is where the courier wrote it), or "" when it is
 * empty, a zero date ("0000-00-00 00:00:00") or in a shape not recognised. A date that can't be read is left out rather than guessed.
 * Handles ISO ("2026-11-12T17:13:31.5"), "2026-11-12 17:13:31", "31 Jul 2019, 03:03 PM" and "28th Aug 2018 07:11 PM".
 */
export function courierMoment(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (text === "" || /^0000-00-00/.test(text)) return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]} ${iso[4] ? `${iso[4]}:${iso[5]}:${iso[6] ?? "00"}` : "00:00:00"}`;
  const words = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*([AaPp][Mm])?)?$/.exec(text);
  if (words) {
    const month = MONTHS[words[2].toLowerCase()];
    if (!month) return "";
    return `${words[3]}-${month}-${two(words[1])} ${words[4] ? clock(words[4], words[5], words[6]) : "00:00:00"}`;
  }
  return "";
}

/** A money figure as text, or "" when it isn't a number. */
export function courierAmount(value: unknown): string {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isFinite(n) ? String(n) : "";
}
