// A made-up Shopify "Export products" file for the sample shop: one row per variant with its SKU, price and "Cost per item",
// plus a few extra-image rows with no SKU, the way a real export has them. The costs are the sample catalog's own, so
// the figures any margin screen shows for the sample can be worked out independently of the code.
import { SAMPLE_PRODUCTS, type SampleProduct } from "./catalog";
import { toCsv } from "./csv";

export const SHOPIFY_PRODUCT_HEADERS = [
  "Handle",
  "Title",
  "Body (HTML)",
  "Vendor",
  "Product Category",
  "Type",
  "Tags",
  "Published",
  "Option1 Name",
  "Option1 Value",
  "Variant SKU",
  "Variant Grams",
  "Variant Inventory Tracker",
  "Variant Inventory Qty",
  "Variant Inventory Policy",
  "Variant Fulfillment Service",
  "Variant Price",
  "Variant Compare At Price",
  "Variant Requires Shipping",
  "Variant Taxable",
  "Variant Barcode",
  "Image Src",
  "Image Position",
  "Cost per item",
  "Status",
] as const;

export const handleOf = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** The file, with every product's cost per item. `costOf` lets a test or a screenshot change one. */
export function productsCsv(products: readonly SampleProduct[] = SAMPLE_PRODUCTS, costOf: (product: SampleProduct) => number | null = (product) => product.cost): string {
  const rows: (string | number | null)[][] = [];
  products.forEach((product, index) => {
    const handle = handleOf(product.title);
    const cost = costOf(product);
    rows.push([
      handle,
      product.title,
      `<p>${product.title}</p>`,
      product.vendor,
      product.category,
      product.category,
      "",
      "true",
      "Title",
      "Default Title",
      product.sku,
      250,
      "shopify",
      100 + index * 7,
      "deny",
      "manual",
      product.price.toFixed(2),
      "",
      "true",
      "true",
      "",
      `https://example.com/${handle}-1.jpg`,
      1,
      cost === null ? "" : cost.toFixed(2),
      "active",
    ]);
    // Every third product has a second picture: a row with a handle and an image and nothing else.
    if (index % 3 === 0) rows.push([handle, "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", `https://example.com/${handle}-2.jpg`, 2, "", ""]);
  });
  return toCsv(SHOPIFY_PRODUCT_HEADERS, rows);
}
