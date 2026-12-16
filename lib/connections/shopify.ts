// Shopify, read through its Admin GraphQL API with the store's own read-only key. What it says is written as the files Shopify's own exports are
// (Orders, Products with Cost per item, Inventory), so the importer that already reads those reads this too.
// The three queries were checked against Shopify's Admin schema for this store.
import type { CatalogProduct } from "@/lib/catalog/store";
import type { JourneyRow } from "@/lib/attribution/store";
import { createHash } from "node:crypto";
import { exportMoment, numericId, toCsv } from "./csv";
import type { DraftRow } from "@/lib/drafts/store";
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

export const SHOPIFY_API_VERSION = "2026-10";

const ORDERS_QUERY = `query SyncOrders($query: String!, $after: String) {
  orders(first: 40, after: $after, query: $query, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt updatedAt cancelledAt
      displayFinancialStatus displayFulfillmentStatus
      currencyCode email phone sourceName
      paymentGatewayNames discountCodes tags
      customAttributes { key value }
      subtotalPriceSet { shopMoney { amount } }
      totalShippingPriceSet { shopMoney { amount } }
      totalTaxSet { shopMoney { amount } }
      totalPriceSet { shopMoney { amount } }
      totalDiscountsSet { shopMoney { amount } }
      totalRefundedSet { shopMoney { amount } }
      shippingAddress { name city province zip phone }
      billingAddress { name }
      transactions(first: 5) { gateway paymentId }
      fulfillments(first: 10) { trackingInfo(first: 5) { number } }
      lineItems(first: 100) {
        pageInfo { hasNextPage }
        nodes { name sku quantity originalUnitPriceSet { shopMoney { amount } } totalDiscountSet { shopMoney { amount } } }
      }
    }
  }
}`;

// What Shopify recorded about how each order's buyer arrived. Its own query, read apart from the orders: if Shopify ever changes or withholds it, only this
// report fails and the orders still sync.
// Draft orders: hand-made orders (phone and WhatsApp sales). Read apart from the orders and only if the key may read them (read_draft_orders).
const DRAFTS_QUERY = `query SyncDrafts($query: String!, $after: String) {
  draftOrders(first: 100, after: $after, query: $query, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name status createdAt updatedAt completedAt invoiceSentAt tags
      subtotalPriceSet { shopMoney { amount } }
      totalDiscountsSet { shopMoney { amount } }
      totalPriceSet { shopMoney { amount } }
      order { id }
    }
  }
}`;

type DraftNode = {
  id: string; name: string; status: string; createdAt: string; updatedAt: string; completedAt: string | null; invoiceSentAt: string | null; tags: string[];
  subtotalPriceSet: { shopMoney: { amount: string } } | null; totalDiscountsSet: { shopMoney: { amount: string } } | null; totalPriceSet: { shopMoney: { amount: string } } | null;
  order: { id: string } | null;
};

export function draftRows(nodes: readonly DraftNode[]): DraftRow[] {
  const money = (m: { shopMoney: { amount: string } } | null) => Number(m?.shopMoney.amount ?? 0) || 0;
  return nodes.map((n) => ({
    id: numericId(n.id), name: n.name, status: n.status, createdAt: n.createdAt, updatedAt: n.updatedAt, completedAt: n.completedAt, invoiceSentAt: n.invoiceSentAt,
    subtotal: money(n.subtotalPriceSet), discount: money(n.totalDiscountsSet), total: money(n.totalPriceSet), orderId: n.order ? numericId(n.order.id) : null, tags: n.tags.length ? n.tags.join(", ") : null,
  }));
}

const JOURNEY_QUERY = `query SyncJourneys($query: String!, $after: String) {
  orders(first: 50, after: $after, query: $query, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      customerJourneySummary {
        ready daysToConversion
        firstVisit { source sourceType utmParameters { source medium campaign content term } }
        lastVisit { source sourceType utmParameters { source medium campaign content term } }
      }
    }
  }
}`;

type VisitNode = { source: string | null; sourceType: string | null; utmParameters: { source: string | null; medium: string | null; campaign: string | null; content?: string | null; term?: string | null } | null } | null;
type JourneyNode = { id: string; customerJourneySummary: { ready: boolean; daysToConversion: number | null; firstVisit: VisitNode; lastVisit: VisitNode } | null };

const visitOf = (v: VisitNode) => (v ? { source: v.source, sourceType: v.sourceType, utmSource: v.utmParameters?.source ?? null, utmMedium: v.utmParameters?.medium ?? null, campaign: v.utmParameters?.campaign ?? null, content: v.utmParameters?.content ?? null, term: v.utmParameters?.term ?? null } : null);

/** Orders that have a journey summary, as rows (an order with none, such as a draft or a point-of-sale sale, is left out rather than stored empty). */
export function journeyRows(nodes: readonly JourneyNode[]): JourneyRow[] {
  return nodes.flatMap((n) => {
    const s = n.customerJourneySummary;
    return s ? [{ orderId: numericId(n.id), ready: s.ready, daysToConversion: s.daysToConversion, first: visitOf(s.firstVisit), last: visitOf(s.lastVisit) }] : [];
  });
}

const COSTS_QUERY = `query SyncCosts($query: String, $after: String) {
  productVariants(first: 100, after: $after, query: $query) {
    pageInfo { hasNextPage endCursor }
    nodes { sku displayName product { handle title } inventoryItem { unitCost { amount } } }
  }
}`;

const STOCK_QUERY = `query SyncStock($query: String, $after: String) {
  productVariants(first: 25, after: $after, query: $query) {
    pageInfo { hasNextPage endCursor }
    nodes {
      sku displayName
      product { handle title }
      inventoryItem {
        tracked
        unitCost { amount }
        inventoryLevels(first: 10) {
          pageInfo { hasNextPage }
          nodes { location { name } quantities(names: ["available", "committed", "incoming", "on_hand", "damaged", "quality_control", "reserved", "safety_stock"]) { name quantity } }
        }
      }
    }
  }
}`;

const CATALOG_QUERY = `query SyncCatalog($after: String) {
  products(first: 10, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id title handle status productType vendor
      featuredImage { url }
      variants(first: 50) { pageInfo { hasNextPage } nodes { id sku title price compareAtPrice } }
    }
  }
}`;

type CatalogNode = {
  id: string; title: string; handle: string | null; status: string | null; productType: string | null; vendor: string | null; featuredImage: { url: string } | null;
  variants: { pageInfo: { hasNextPage: boolean }; nodes: { id: string; sku: string | null; title: string | null; price: string | null; compareAtPrice: string | null }[] };
};

/** Pure: Shopify's products as catalog rows. */
export function catalogRows(nodes: readonly CatalogNode[]): CatalogProduct[] {
  const num = (v: string | null) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  return nodes.map((n) => ({
    id: numericId(n.id), title: n.title, handle: n.handle, status: n.status, productType: n.productType || null, vendor: n.vendor || null, imageUrl: n.featuredImage?.url ?? null,
    variants: n.variants.nodes.map((v) => ({ id: numericId(v.id), sku: v.sku?.trim() || null, title: v.title && v.title !== "Default Title" ? v.title : null, price: num(v.price) ?? 0, compareAtPrice: num(v.compareAtPrice) })),
  }));
}

const PROBE_QUERY = `query Probe { shop { name currencyCode ianaTimezone } currentAppInstallation { accessScopes { handle } } }`;

type Money = { shopMoney: { amount: string } } | null;
const amount = (money: Money | undefined): string => money?.shopMoney?.amount ?? "";

type OrderNode = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string | null;
  currencyCode: string;
  email: string | null;
  phone: string | null;
  sourceName: string | null;
  paymentGatewayNames: string[];
  discountCodes: string[];
  tags?: string[];
  customAttributes?: { key: string; value: string | null }[];
  subtotalPriceSet: Money;
  totalShippingPriceSet: Money;
  totalTaxSet: Money;
  totalPriceSet: Money;
  totalDiscountsSet: Money;
  totalRefundedSet: Money;
  shippingAddress: { name: string | null; city: string | null; province: string | null; zip: string | null; phone: string | null } | null;
  billingAddress: { name: string | null } | null;
  transactions: { gateway: string | null; paymentId: string | null }[];
  /** Optional so an answer from before this was asked for still reads. */
  fulfillments?: { trackingInfo: { number: string | null }[] }[];
  lineItems: { pageInfo: { hasNextPage: boolean }; nodes: { name: string; sku: string | null; quantity: number; originalUnitPriceSet: Money; totalDiscountSet: Money }[] };
};

/** Shopify's own wording in its export: lower case, with an underscore ("partially_refunded"). */
const financial = (status: string | null): string => (status ?? "").toLowerCase();
const fulfillment = (status: string | null): string => {
  switch (status) {
    case "FULFILLED":
      return "fulfilled";
    case "PARTIALLY_FULFILLED":
      return "partial";
    case "RESTOCKED":
      return "restocked";
    default:
      return "unfulfilled";
  }
};

export const ORDER_HEADERS = [
  "Name", "Id", "Email", "Created at", "Financial Status", "Fulfillment Status", "Currency", "Subtotal", "Shipping", "Taxes", "Total", "Discount Code",
  "Discount Amount", "Payment Method", "Payment Reference", "Tracking Numbers", "Refunded Amount", "Cancelled at", "Source", "Shipping Name", "Shipping City",
  "Shipping Province Name", "Shipping Zip", "Phone", "Lineitem quantity", "Lineitem name", "Lineitem price", "Lineitem sku", "Lineitem discount", "Tags", "Note Attributes",
] as const;

// Only what says how the order was paid is passed on, in the export's own "key: value" lines. The other attributes a checkout writes (the buyer's IP address,
// browser, cart token) are personal or useless here and are never copied into the app.
const KEPT_ATTRIBUTES = /^payment[_ ](sub[_ ])?method$/i;
const noteAttributes = (list: OrderNode["customAttributes"]): string =>
  (list ?? [])
    .filter((entry) => KEPT_ATTRIBUTES.test(entry.key) && entry.value)
    .map((entry) => `${entry.key}: ${entry.value}`)
    .join("\n");

/** The AWBs of an order's fulfilments, once each, space separated (an AWB has no spaces). */
const trackingOf = (order: OrderNode): string =>
  [...new Set((order.fulfillments ?? []).flatMap((f) => f.trackingInfo.map((t) => (t.number ?? "").trim().replace(/\s+/g, ""))).filter((n) => n !== ""))].join(" ");

/** Orders as Shopify's "Export orders" CSV has them: one row per line item, the order's own columns on its first row only. */
export function ordersCsv(orders: readonly OrderNode[]): { csv: string; rows: number } {
  const rows: (string | number)[][] = [];
  for (const order of orders) {
    const items = order.lineItems.nodes.length > 0 ? order.lineItems.nodes : [null];
    items.forEach((item, index) => {
      const first = index === 0;
      const address = order.shippingAddress;
      const reference = order.transactions.map((transaction) => transaction.paymentId).find((value) => value && value.trim() !== "") ?? "";
      rows.push([
        order.name,
        first ? numericId(order.id) : "",
        first ? (order.email ?? "") : "",
        first ? exportMoment(order.createdAt) : "",
        first ? financial(order.displayFinancialStatus) : "",
        first ? fulfillment(order.displayFulfillmentStatus) : "",
        first ? order.currencyCode : "",
        first ? amount(order.subtotalPriceSet) : "",
        first ? amount(order.totalShippingPriceSet) : "",
        first ? amount(order.totalTaxSet) : "",
        first ? amount(order.totalPriceSet) : "",
        first ? order.discountCodes.join(", ") : "",
        first ? amount(order.totalDiscountsSet) : "",
        first ? order.paymentGatewayNames.join(", ") : "",
        first ? reference : "",
        first ? trackingOf(order) : "",
        first ? amount(order.totalRefundedSet) : "",
        first ? exportMoment(order.cancelledAt) : "",
        first ? (order.sourceName ?? "") : "",
        first ? (address?.name ?? order.billingAddress?.name ?? "") : "",
        first ? (address?.city ?? "") : "",
        first ? (address?.province ?? "") : "",
        first ? (address?.zip ?? "") : "",
        first ? (address?.phone ?? order.phone ?? "") : "",
        item ? item.quantity : 0,
        item?.name ?? "",
        item ? amount(item.originalUnitPriceSet) : "",
        item?.sku ?? "",
        item ? amount(item.totalDiscountSet) : "",
        first ? (order.tags ?? []).join(", ") : "",
        first ? noteAttributes(order.customAttributes) : "",
      ]);
    });
  }
  return { csv: toCsv(ORDER_HEADERS, rows), rows: rows.length };
}

type VariantNode = {
  sku: string | null;
  displayName: string;
  product: { handle: string; title: string };
  inventoryItem: {
    tracked?: boolean;
    unitCost: { amount: string } | null;
    inventoryLevels?: { nodes: { location: { name: string }; quantities: { name: string; quantity: number }[] }[] };
  } | null;
};

export function costsCsv(variants: readonly VariantNode[]): { csv: string; rows: number } {
  const rows = variants.filter((variant) => (variant.sku ?? "").trim() !== "").map((variant) => [variant.product.handle, variant.product.title, variant.sku, variant.inventoryItem?.unitCost?.amount ?? ""]);
  return { csv: toCsv(["Handle", "Title", "Variant SKU", "Cost per item"], rows), rows: rows.length };
}

/** "Unavailable" in Shopify's export is everything that is on hand but can't be sold: damaged, in quality control, reserved, or kept as safety stock. */
const UNAVAILABLE = ["damaged", "quality_control", "reserved", "safety_stock"];

export function stockCsv(variants: readonly VariantNode[]): { csv: string; rows: number } {
  const rows: (string | number)[][] = [];
  for (const variant of variants) {
    const item = variant.inventoryItem;
    // A variant the store doesn't count says nothing about stock (its export says "not stocked"), so it has no row.
    if (!item || item.tracked === false || (variant.sku ?? "").trim() === "") continue;
    for (const level of item.inventoryLevels?.nodes ?? []) {
      const quantity = (name: string) => level.quantities.find((entry) => entry.name === name)?.quantity ?? 0;
      rows.push([
        variant.displayName,
        variant.sku as string,
        level.location.name,
        quantity("available"),
        quantity("committed"),
        UNAVAILABLE.reduce((sum, name) => sum + quantity(name), 0),
        quantity("incoming"),
        quantity("on_hand"),
      ]);
    }
  }
  return {
    csv: toCsv(["Title", "SKU", "Location", "Available (not editable)", "Committed (not editable)", "Unavailable (not editable)", "Incoming (not editable)", "On hand (current)"], rows),
    rows: rows.length,
  };
}

// ── Talking to Shopify ─────────────────────────────────────────────────────────────────────────

const originOf = (shop: string, allowLocal: boolean) => `${allowLocal && /^(127\.0\.0\.1|localhost):/.test(shop) ? "http" : "https"}://${shop}`;
const endpointFor = (shop: string, allowLocal: boolean) => `${originOf(shop, allowLocal)}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

// An app made in the Shopify Dev Dashboard has no token to copy: its Client ID and Client secret are exchanged for one that lasts 24 hours (the
// "client credentials grant"), and the app asks again when it runs out. The token lives in this program's memory only, never in the database.
const minted = new Map<string, { token: string; expiresAt: number }>();
const RENEW_BEFORE_MS = 5 * 60_000;
const mintedKey = (shop: string, keys: Record<string, string>) => `${shop}|${keys.clientId}|${createHash("sha256").update(keys.clientSecret ?? "").digest("hex").slice(0, 16)}`;

/** For tests: forget every token minted so far. */
export const forgetMintedTokens = () => minted.clear();

async function accessTokenFor(shop: string, keys: Record<string, string>, http: Http, allowLocal: boolean, fresh = false): Promise<string> {
  if (keys.accessToken) return keys.accessToken;
  const id = mintedKey(shop, keys);
  const have = minted.get(id);
  if (!fresh && have && have.expiresAt - Date.now() > RENEW_BEFORE_MS) return have.token;
  let body: { access_token?: unknown; expires_in?: unknown };
  try {
    body = (await requestJson(
      `${originOf(shop, allowLocal)}/admin/oauth/access_token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({ grant_type: "client_credentials", client_id: keys.clientId ?? "", client_secret: keys.clientSecret ?? "" }).toString(),
      },
      http,
      keys,
      "Shopify",
    )) as typeof body;
  } catch (error) {
    // A refusal here is about the Client ID, the Client secret or the store, not about a token, so it is said that way.
    if (error instanceof ConnectorError && (error.needsAttention || error.message.startsWith("Shopify said:"))) {
      if (/shop_not_permitted/.test(error.message)) {
        throw new ConnectorError("Shopify says this app can't be used for this store (shop_not_permitted): the app and the store must be in the same Shopify organization in the Dev Dashboard. Create or move the app there, or use an access token from an app made in this store's admin.", true);
      }
      throw new ConnectorError(`Shopify didn't give a token for this Client ID and Client secret. Check both on the app's Settings page, that the app is installed on ${shop}, and that its version with the read permissions is released.${error.message.startsWith("Shopify said:") ? ` (${error.message.slice(0, 160)})` : ""}`, true);
    }
    throw error;
  }
  if (typeof body.access_token !== "string" || body.access_token === "") throw new ConnectorError("Shopify didn't send an access token.");
  const seconds = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 3600;
  minted.set(id, { token: body.access_token, expiresAt: Date.now() + seconds * 1000 });
  return body.access_token;
}

type GraphqlBody = { data?: Record<string, unknown>; errors?: { message?: string; extensions?: { code?: string } }[] };

async function graphql<T>(shop: string, keys: Record<string, string>, query: string, variables: Record<string, unknown>, http: Http, allowLocal: boolean): Promise<T> {
  let token = await accessTokenFor(shop, keys, http, allowLocal);
  let renewed = false;
  for (let attempt = 0; ; attempt += 1) {
    let body: GraphqlBody;
    try {
      body = (await requestJson(
        endpointFor(shop, allowLocal),
        { method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token }, body: JSON.stringify({ query, variables }) },
        http,
        { ...keys, accessToken: token },
        "Shopify",
      )) as GraphqlBody;
    } catch (error) {
      // A minted token can stop working before its 24 hours are up (the secret was changed, the app reinstalled): get a fresh one once.
      if (!renewed && !keys.accessToken && error instanceof ConnectorError && error.needsAttention && /refused the key/.test(error.message)) {
        renewed = true;
        token = await accessTokenFor(shop, keys, http, allowLocal, true);
        continue;
      }
      throw error;
    }
    if (body.errors?.length) {
      const throttled = body.errors.some((error) => error.extensions?.code === "THROTTLED");
      if (throttled && attempt < 6) {
        await http.wait(2000 * (attempt + 1));
        continue;
      }
      const access = body.errors.some((error) => error.extensions?.code === "ACCESS_DENIED");
      throw new ConnectorError(`Shopify said: ${body.errors.map((error) => error.message ?? "an error").join("; ").slice(0, 300)}`, access);
    }
    if (!body.data) throw new ConnectorError("Shopify sent an empty answer.");
    return body.data as T;
  }
}

type Page<N> = { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: N[] };

async function pages<N>(read: (after: string | null) => Promise<Page<N>>, maxPages: number): Promise<{ nodes: N[]; complete: boolean }> {
  const nodes: N[] = [];
  let after: string | null = null;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await read(after);
    nodes.push(...result.nodes);
    if (!result.pageInfo.hasNextPage || !result.pageInfo.endCursor) return { nodes, complete: true };
    after = result.pageInfo.endCursor;
  }
  return { nodes, complete: false };
}

const DAY = 86_400_000;
/** The costs and the stock change slowly: the costs are read at most daily, the stock every few hours. */
const COSTS_EVERY_MS = DAY;
const STOCK_EVERY_MS = 6 * 3_600_000;
const OVERLAP_MS = 10 * 60_000;
const MAX_ORDER_PAGES = 400;

export function createShopifyConnector(http: Http = realHttp): Connector {
  return {
    source: "shopify",

    async verify(keys, shop, { allowLocal }): Promise<VerifyResult> {
      try {
        const data = await graphql<{ shop: { name: string; currencyCode: string; ianaTimezone: string }; currentAppInstallation: { accessScopes: { handle: string }[] } }>(shop, keys, PROBE_QUERY, {}, http, allowLocal);
        const scopes = new Set(data.currentAppInstallation.accessScopes.map((scope) => scope.handle));
        // A write permission includes its read permission, and Shopify may list only the write one.
        const missing = ["read_orders", "read_products", "read_inventory"].filter((scope) => !scopes.has(scope) && !scopes.has(`write_${scope.slice(5)}`));
        if (missing.length > 0) return { ok: false, error: `The key works for ${data.shop.name}, but it can't read everything the app needs. Add these permissions to the app and try again: ${missing.join(", ")}.` };
        const older = scopes.has("read_all_orders") ? " It can read orders of any age." : " It can read the last 60 days of orders (add read_all_orders to reach older ones).";
        return { ok: true, detail: `Connected to ${data.shop.name} (${data.shop.currencyCode}, ${data.shop.ianaTimezone}).${older}` };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Shopify couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, account: shop, cursor, now, allowLocal } = context;
      const jobs: SyncJob[] = [];
      const run = async <T>(query: string, variables: Record<string, unknown>) => graphql<T>(shop, keys, query, variables, http, allowLocal);

      // Orders: everything changed since the cursor (a little earlier, so nothing slips between two syncs). The first time: from a few days before the
      // newest order this brand already has, or a year back (Shopify gives only 60 days unless the key may read all orders).
      const since = cursor.orders ? new Date(new Date(cursor.orders).getTime() - OVERLAP_MS) : context.latestOrderAt ? new Date(context.latestOrderAt.getTime() - 3 * DAY) : new Date(now.getTime() - 365 * DAY);
      const found = await pages<OrderNode>(async (after) => (await run<{ orders: Page<OrderNode> }>(ORDERS_QUERY, { query: `updated_at:>='${since.toISOString()}'`, after })).orders, MAX_ORDER_PAGES);
      if (found.nodes.some((order) => order.lineItems.pageInfo.hasNextPage)) {
        // More than 100 lines on one order is unheard of for this business; say so rather than quietly dropping some.
        throw new ConnectorError("An order has more than 100 line items, which this connection doesn't read yet. Import that order from Shopify's export file.");
      }
      const newest = found.nodes.reduce((latest, order) => (order.updatedAt > latest ? order.updatedAt : latest), cursor.orders ?? "");
      const orders = ordersCsv(found.nodes);
      jobs.push({ report: "orders", source: "shopify", reportType: "orders", label: "orders", csv: orders.csv, rows: found.nodes.length, cursor: found.complete ? newest || now.toISOString() : newest });

      // How each recent order's buyer arrived. Attribution fills in for a few hours after an order, so the last few days are read again every time.
      try {
        const sinceJourney = cursor.journeys ? new Date(new Date(cursor.journeys).getTime() - 3 * DAY) : new Date(now.getTime() - 60 * DAY);
        const read = await pages<JourneyNode>(async (after) => (await run<{ orders: Page<JourneyNode> }>(JOURNEY_QUERY, { query: `created_at:>='${sinceJourney.toISOString()}'`, after })).orders, MAX_ORDER_PAGES);
        const rows = journeyRows(read.nodes);
        jobs.push({ report: "journeys", source: "shopify", reportType: "journeys", label: "order sources", csv: "", rows: rows.length, cursor: read.complete ? now.toISOString() : (cursor.journeys ?? now.toISOString()), journeys: rows });
      } catch (error) {
        jobs.push({ report: "journeys", source: "shopify", reportType: "journeys", label: "order sources", csv: "", rows: 0, cursor: cursor.journeys ?? "", problem: `Order sources couldn't be read: ${error instanceof Error ? error.message : "Shopify didn't answer."} Orders were still read.` });
      }

      // Draft orders, read again from a few days before the last read. If the key can't read them, only this report fails.
      try {
        const sinceDraft = cursor.drafts ? new Date(new Date(cursor.drafts).getTime() - 3 * DAY) : new Date(now.getTime() - 365 * DAY);
        const read = await pages<DraftNode>(async (after) => (await run<{ draftOrders: Page<DraftNode> }>(DRAFTS_QUERY, { query: `updated_at:>='${sinceDraft.toISOString()}'`, after })).draftOrders, MAX_ORDER_PAGES);
        const rows = draftRows(read.nodes);
        jobs.push({ report: "drafts", source: "shopify", reportType: "drafts", label: "draft orders", csv: "", rows: rows.length, cursor: read.complete ? now.toISOString() : (cursor.drafts ?? now.toISOString()), drafts: rows });
      } catch (error) {
        jobs.push({ report: "drafts", source: "shopify", reportType: "drafts", label: "draft orders", csv: "", rows: 0, cursor: cursor.drafts ?? "", problem: `Draft orders couldn't be read: ${error instanceof Error ? error.message : "Shopify didn't answer."} Add the read_draft_orders permission to the app if it is missing. Orders were still read.` });
      }

      const due = (key: string, every: number) => !cursor[key] || now.getTime() - new Date(cursor[key]).getTime() >= every;
      const costsDue = due("products", COSTS_EVERY_MS);
      const stockDue = due("inventory", STOCK_EVERY_MS);

      if (stockDue) {
        const variants = await pages<VariantNode>(async (after) => (await run<{ productVariants: Page<VariantNode> }>(STOCK_QUERY, { query: null, after })).productVariants, 400);
        const stock = stockCsv(variants.nodes);
        jobs.push({ report: "inventory", source: "shopify", reportType: "inventory", label: "inventory", csv: stock.csv, rows: stock.rows, cursor: now.toISOString() });
        if (costsDue) {
          const costs = costsCsv(variants.nodes);
          jobs.push({ report: "products", source: "shopify", reportType: "products", label: "product costs", csv: costs.csv, rows: costs.rows, cursor: now.toISOString() });
        }
      } else if (costsDue) {
        const variants = await pages<VariantNode>(async (after) => (await run<{ productVariants: Page<VariantNode> }>(COSTS_QUERY, { query: null, after })).productVariants, 400);
        const costs = costsCsv(variants.nodes);
        jobs.push({ report: "products", source: "shopify", reportType: "products", label: "product costs", csv: costs.csv, rows: costs.rows, cursor: now.toISOString() });
      }
      if (due("catalog", COSTS_EVERY_MS)) {
        try {
          const read = await pages<CatalogNode>(async (after) => (await run<{ products: Page<CatalogNode> }>(CATALOG_QUERY, { after })).products, 100);
          const rows = catalogRows(read.nodes);
          if (rows.length > 0 || !read.complete) jobs.push({ report: "catalog", source: "shopify", reportType: "catalog", label: "product catalog", csv: "", rows: rows.length, cursor: read.complete ? now.toISOString() : (cursor.catalog ?? ""), catalog: rows });
        } catch (error) {
          jobs.push({ report: "catalog", source: "shopify", reportType: "catalog", label: "product catalog", csv: "", rows: 0, cursor: cursor.catalog ?? "", problem: `The product catalog couldn't be read: ${error instanceof Error ? error.message : "Shopify didn't answer."} Orders were still read.` });
        }
      }
      return jobs;
    },
  };
}

export const shopifyConnector = createShopifyConnector();
