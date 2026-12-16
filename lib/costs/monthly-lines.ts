// The cost lines of a month's real bills, in the order a P&L reads them. They follow the supplier invoices the business actually receives (Prozo's freight
// and warehouse invoices, GoKwik's, the ad platforms', the WhatsApp tool's), so a month can be typed in straight from them, ex-GST.
// Pure and browser-safe: the entry screen and the monthly P&L are both drawn from it.

export const MONTHLY_SECTIONS = ["shipment", "fulfilment", "gateway", "marketing", "fixed"] as const;
export type MonthlySection = (typeof MONTHLY_SECTIONS)[number];

export type MonthlyLine = {
  key: string;
  section: MonthlySection | "cogs";
  label: string;
  /** Where the figure is found, said under the box. */
  source: string;
  /** May be negative: a credit or refund, or spend that is taken out of marketing. */
  signed?: boolean;
  /** For marketing lines the ad platforms already report, the month's figure is read from them when no bill is entered. */
  fromAds?: "meta" | "google";
};

export const SECTION_TITLE: Record<MonthlySection | "cogs", string> = {
  cogs: "Cost of goods sold",
  shipment: "Logistics: shipment (Prozo freight invoice)",
  fulfilment: "Logistics: fulfilment (Prozo warehouse invoice)",
  gateway: "Payment gateway (GoKwik)",
  marketing: "Marketing",
  fixed: "Fixed operating costs",
};

export const MONTHLY_LINES: readonly MonthlyLine[] = [
  { key: "cogs", section: "cogs", label: "Product cost (COGS)", source: "What the goods sold in the month cost, ex-GST." },

  { key: "forward_freight", section: "shipment", label: "Forward freight", source: "Freight invoice, base freight." },
  { key: "cod_handling", section: "shipment", label: "COD handling charge", source: "Freight invoice, COD charge." },
  { key: "rto_freight", section: "shipment", label: "RTO freight", source: "Freight invoice, returned shipments." },
  { key: "quality_check", section: "shipment", label: "Quality check charge", source: "Freight invoice." },
  { key: "cod_refunds", section: "shipment", label: "Less: COD charge refunds and credits", source: "Freight invoice, refunded amount. Enter as a minus.", signed: true },
  { key: "notifications", section: "shipment", label: "SMS, WhatsApp and NDR notifications", source: "Freight invoice summary." },

  { key: "inward", section: "fulfilment", label: "Warehousing: inward handling", source: "Warehouse invoice." },
  { key: "pick_pack", section: "fulfilment", label: "Warehousing: outward pick and pack", source: "Warehouse invoice." },
  { key: "rto_processing", section: "fulfilment", label: "Warehousing: RTO processing", source: "Warehouse invoice." },
  { key: "storage", section: "fulfilment", label: "Warehousing: storage", source: "Warehouse invoice. If it is shared with another brand, enter the invoice total and this brand's share." },
  { key: "loading", section: "fulfilment", label: "Warehousing: loading and unloading", source: "Warehouse invoice (shared lines: use the share)." },
  { key: "prozo_packaging", section: "fulfilment", label: "Prozo packaging material", source: "Warehouse invoice (shared lines: use the share)." },
  { key: "software", section: "fulfilment", label: "Warehousing: software and tech charges", source: "Warehouse invoice." },
  { key: "label_printing", section: "fulfilment", label: "Invoice and label printing", source: "Warehouse invoice." },
  { key: "engraving", section: "fulfilment", label: "Engraving service", source: "Warehouse invoice." },
  { key: "shipper_packaging", section: "fulfilment", label: "Shipper packaging (boxes)", source: "Box rate times orders shipped." },

  { key: "gokwik_cod", section: "gateway", label: "COD commission", source: "GoKwik invoice." },
  { key: "gokwik_upi", section: "gateway", label: "Prepaid fee: UPI", source: "GoKwik invoice or settlement report." },
  { key: "gokwik_cards", section: "gateway", label: "Prepaid fee: cards", source: "GoKwik invoice or settlement report." },
  { key: "gokwik_other", section: "gateway", label: "Prepaid fee: other methods", source: "GoKwik invoice or settlement report." },

  { key: "meta_ads", section: "marketing", label: "Meta ads", source: "Meta billing report, ex-GST. Left empty, the month's spend from the Meta data is used.", fromAds: "meta" },
  { key: "google_ads", section: "marketing", label: "Google Ads", source: "Google Ads invoice, ex-GST. Left empty, the month's spend from the Google data is used.", fromAds: "google" },
  { key: "whatsapp", section: "marketing", label: "WhatsApp messaging (wallet top-ups)", source: "Messaging tool invoice, net of the retainer." },
  { key: "branding_ads", section: "marketing", label: "Less: branding ads run for the marketing team", source: "Spend taken out of the D2C marketing cost. Enter as a minus.", signed: true },
  { key: "other_marketing", section: "marketing", label: "Other marketing", source: "Anything else, ex-GST." },

  { key: "retainer", section: "fixed", label: "Marketing retainer", source: "Monthly retainer, ex-GST." },
  { key: "web_dev", section: "fixed", label: "Web development retainer", source: "Monthly retainer, ex-GST." },
  { key: "shopify_hosting", section: "fixed", label: "Shopify hosting", source: "Shopify bill, ex-GST." },
  { key: "shopify_addons", section: "fixed", label: "Shopify add-on charges", source: "Shopify bill, ex-GST." },
  { key: "other_fixed", section: "fixed", label: "Other fixed costs", source: "Anything else that does not change with orders." },
];

export const LINE_KEYS: readonly string[] = MONTHLY_LINES.map((line) => line.key);
export const lineOf = (key: string): MonthlyLine | undefined => MONTHLY_LINES.find((line) => line.key === key);
export const linesIn = (section: MonthlySection | "cogs"): MonthlyLine[] => MONTHLY_LINES.filter((line) => line.section === section);

/** The brand's share of an invoice: the total times the percent. Rounded to the paisa. */
export function shareOf(total: number, percent: number): number {
  return Math.round(total * percent) / 100;
}
