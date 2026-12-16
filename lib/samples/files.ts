// The sample files the app can hand out, so a person can try the Import Center (and see every screen filled in) before
// they have a real export to hand. Only the descriptions live here, so a screen can know a sample exists without
// pulling in the generator; the file itself is built by app/api/samples/[id]/route.ts.
//
// Everything in a sample is made up, and the files are named SAMPLE-..., which is how the app recognises them: while
// one is loaded, every screen and export says that some of what it shows is sample data.

export type SampleFile = {
  id: string;
  source: string;
  reportType: string;
  fileName: string;
  /** One line for the person about to download it. */
  about: string;
};

export const SAMPLE_FILES: readonly SampleFile[] = [
  {
    id: "shopify-orders",
    source: "shopify",
    reportType: "orders",
    fileName: "SAMPLE-shopify-orders.csv",
    about: "About 1,600 made-up orders over 90 days, in the same columns as Shopify's Export orders file.",
  },
  {
    id: "shopify-products",
    source: "shopify",
    reportType: "products",
    fileName: "SAMPLE-shopify-products.csv",
    about: "The twelve made-up products behind the sample orders, in the same columns as Shopify's Export products file, with each one's cost per item.",
  },
  {
    id: "meta-campaigns",
    source: "meta_ads",
    reportType: "campaign_performance",
    fileName: "SAMPLE-meta-campaigns.csv",
    about: "Daily figures for four made-up campaigns over the same 90 days as the sample orders, as Ads Manager exports them with the Day breakdown.",
  },
  {
    id: "meta-ad-sets",
    source: "meta_ads",
    reportType: "ad_set_performance",
    fileName: "SAMPLE-meta-ad-sets.csv",
    about: "The same four campaigns split into eight ad sets, one row per ad set and day.",
  },
  {
    id: "prozo-shipments",
    source: "prozo",
    reportType: "shipments",
    fileName: "SAMPLE-prozo-shipments.csv",
    about: "About 1,700 made-up parcels for the sample orders: couriers, delivery times, failed attempts, returns to origin, courier charges and COD paid back.",
  },
  {
    id: "shopify-inventory",
    source: "shopify",
    reportType: "inventory",
    fileName: "SAMPLE-shopify-inventory.csv",
    about: "What is in stock for the sample products, in the same columns as Shopify's Inventory export (Available, Committed, Unavailable, Incoming, On hand), with one product written as \"not stocked\". Shaped to show every stock situation: out, low, healthy, too much, never sold, sold but not counted.",
  },
  {
    id: "prozo-stock",
    source: "prozo",
    reportType: "stock",
    fileName: "SAMPLE-prozo-stock.csv",
    about: "The warehouses' count for the same products, split between two warehouses, dated the last day of the sample orders. Prozo's real column names may differ: the mapping step lets you match them.",
  },
  {
    id: "payu-transactions",
    source: "payu",
    reportType: "transactions",
    fileName: "SAMPLE-payu-transactions.csv",
    about: "Made-up payment attempts for the sample orders: UPI, cards and net banking, failed and abandoned attempts, a few chargebacks, the fee and GST on each payment, and the payout it was settled in.",
  },
  {
    id: "payu-refunds",
    source: "payu",
    reportType: "refunds",
    fileName: "SAMPLE-payu-refunds.csv",
    about: "The refunds for the sample prepaid orders that Shopify shows as refunded, a few days after each payment.",
  },
  {
    id: "payu-settlement",
    source: "payu",
    reportType: "settlement",
    fileName: "SAMPLE-payu-settlement.csv",
    about: "A payout for each working day: gross, fees, GST, refunds adjusted and the net amount paid to the bank.",
  },
  {
    id: "google-campaigns",
    source: "google_ads",
    reportType: "campaign_performance",
    fileName: "SAMPLE-google-campaigns.csv",
    about: "Daily figures for three made-up campaigns over the same 90 days, in Google Ads' campaign report layout (title lines above the header, a totals row below).",
  },
];

export function sampleFileFor(source: string, reportType: string): SampleFile | null {
  return SAMPLE_FILES.find((file) => file.source === source && file.reportType === reportType) ?? null;
}

export function sampleFileById(id: string): SampleFile | null {
  return SAMPLE_FILES.find((file) => file.id === id) ?? null;
}
