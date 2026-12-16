import { parse } from "csv-parse/sync";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeHttp, type Call, type Reply } from "./fake-http";
import { ORDER_HEADERS, SHOPIFY_API_VERSION, costsCsv, createShopifyConnector, forgetMintedTokens, ordersCsv, stockCsv } from "./shopify";
import { ConnectorError, type CollectContext } from "./types";

type Order = Parameters<typeof ordersCsv>[0][number];
type Variant = Parameters<typeof costsCsv>[0][number];

const money = (amount: string) => ({ shopMoney: { amount } });
const order = (over: Partial<Order> = {}): Order => ({
  id: "gid://shopify/Order/1001",
  name: "#1001",
  createdAt: "2026-11-06T11:08:10+05:30",
  updatedAt: "2026-11-06T06:00:00Z",
  cancelledAt: null,
  displayFinancialStatus: "PARTIALLY_REFUNDED",
  displayFulfillmentStatus: "PARTIALLY_FULFILLED",
  currencyCode: "INR",
  email: "asha@example.com",
  phone: "+919811111111",
  sourceName: "web",
  paymentGatewayNames: ["PayU", "Gift Card"],
  discountCodes: ["WELCOME", "FESTIVE"],
  subtotalPriceSet: money("1000.00"),
  totalShippingPriceSet: money("50.00"),
  totalTaxSet: money("180.00"),
  totalPriceSet: money("1050.00"),
  totalDiscountsSet: money("100.00"),
  totalRefundedSet: money("250.00"),
  shippingAddress: { name: "Asha Rao", city: "Pune", province: "Maharashtra", zip: "411001", phone: "+919800000000" },
  billingAddress: { name: "Asha R" },
  transactions: [
    { gateway: "gift_card", paymentId: null },
    { gateway: "payu", paymentId: "pay_77" },
  ],
  lineItems: {
    pageInfo: { hasNextPage: false },
    nodes: [
      { name: "Gel pen, blue", sku: "PEN-1", quantity: 2, originalUnitPriceSet: money("500.00"), totalDiscountSet: money("100.00") },
      { name: "Refill", sku: null, quantity: 1, originalUnitPriceSet: money("0.00"), totalDiscountSet: money("0.00") },
    ],
  },
  ...over,
});

const variant = (over: Partial<Variant> & { levels?: { location: string; q: Record<string, number> }[] } = {}): Variant => {
  const { levels, ...rest } = over;
  return {
    sku: "PEN-1",
    displayName: "Gel pen - Blue",
    product: { handle: "gel-pen", title: "Gel pen" },
    inventoryItem: {
      tracked: true,
      unitCost: { amount: "62.50" },
      inventoryLevels: { nodes: (levels ?? [{ location: "Pune warehouse", q: { available: 40, committed: 5, incoming: 10, on_hand: 49, damaged: 2, quality_control: 1, reserved: 0, safety_stock: 3 } }]).map((level) => ({ location: { name: level.location }, quantities: Object.entries(level.q).map(([name, quantity]) => ({ name, quantity })) })) },
    },
    ...rest,
  };
};

const read = (csv: string) => parse(csv, { columns: true, skip_empty_lines: true, relax_column_count: false }) as Record<string, string>[];

describe("ordersCsv", () => {
  it("writes Shopify's own export: one row per line, the order's columns on the first", () => {
    const { csv, rows } = ordersCsv([order()]);
    expect(rows).toBe(2);
    expect(Object.keys(read(csv)[0])).toEqual([...ORDER_HEADERS]);
    const [first, second] = read(csv);
    expect(first).toMatchObject({
      Name: "#1001",
      Id: "1001",
      Email: "asha@example.com",
      "Created at": "2026-11-06 05:38:10 +0000",
      "Financial Status": "partially_refunded",
      "Fulfillment Status": "partial",
      Currency: "INR",
      Subtotal: "1000.00",
      Shipping: "50.00",
      Taxes: "180.00",
      Total: "1050.00",
      "Discount Code": "WELCOME, FESTIVE",
      "Discount Amount": "100.00",
      "Payment Method": "PayU, Gift Card",
      "Payment Reference": "pay_77",
      "Refunded Amount": "250.00",
      "Cancelled at": "",
      Source: "web",
      "Shipping Name": "Asha Rao",
      "Shipping City": "Pune",
      "Shipping Province Name": "Maharashtra",
      "Shipping Zip": "411001",
      Phone: "+919800000000",
      "Lineitem quantity": "2",
      "Lineitem name": "Gel pen, blue",
      "Lineitem price": "500.00",
      "Lineitem sku": "PEN-1",
      "Lineitem discount": "100.00",
    });
    expect(second).toMatchObject({ Name: "#1001", Id: "", Email: "", Total: "", "Lineitem quantity": "1", "Lineitem name": "Refill", "Lineitem sku": "" });
  });

  it("keeps an order with no lines, a cancelled order and a missing address", () => {
    const { csv, rows } = ordersCsv([order({ lineItems: { pageInfo: { hasNextPage: false }, nodes: [] }, cancelledAt: "2026-11-07T00:00:00Z", shippingAddress: null, displayFulfillmentStatus: null })]);
    expect(rows).toBe(1);
    expect(read(csv)[0]).toMatchObject({ "Cancelled at": "2026-11-07 00:00:00 +0000", "Shipping Name": "Asha R", "Shipping City": "", Phone: "+919811111111", "Fulfillment Status": "unfulfilled", "Lineitem quantity": "0" });
  });
});

describe("costsCsv and stockCsv", () => {
  it("lists a cost per SKU and skips variants with no SKU", () => {
    const { csv, rows } = costsCsv([variant(), variant({ sku: "" }), variant({ sku: "PEN-2", inventoryItem: { unitCost: null } })]);
    expect(rows).toBe(2);
    expect(read(csv)).toEqual([
      { Handle: "gel-pen", Title: "Gel pen", "Variant SKU": "PEN-1", "Cost per item": "62.50" },
      { Handle: "gel-pen", Title: "Gel pen", "Variant SKU": "PEN-2", "Cost per item": "" },
    ]);
  });

  it("writes one row per location, with unavailable as everything on hand that can't be sold", () => {
    const { csv, rows } = stockCsv([variant({ levels: [{ location: "Pune warehouse", q: { available: 40, committed: 5, incoming: 10, on_hand: 49, damaged: 2, quality_control: 1, safety_stock: 3 } }, { location: "Shop", q: { available: 1, on_hand: 1 } }] })]);
    expect(rows).toBe(2);
    expect(read(csv)).toEqual([
      { Title: "Gel pen - Blue", SKU: "PEN-1", Location: "Pune warehouse", "Available (not editable)": "40", "Committed (not editable)": "5", "Unavailable (not editable)": "6", "Incoming (not editable)": "10", "On hand (current)": "49" },
      { Title: "Gel pen - Blue", SKU: "PEN-1", Location: "Shop", "Available (not editable)": "1", "Committed (not editable)": "0", "Unavailable (not editable)": "0", "Incoming (not editable)": "0", "On hand (current)": "1" },
    ]);
  });

  it("says nothing about stock the store doesn't count or can't identify", () => {
    const untracked = variant({ inventoryItem: { tracked: false, unitCost: null, inventoryLevels: { nodes: [{ location: { name: "X" }, quantities: [{ name: "on_hand", quantity: 9 }] }] } } });
    expect(stockCsv([untracked, variant({ sku: null })]).rows).toBe(0);
  });
});

// ── The connector, against a pretend Shopify ───────────────────────────────────────────────────

const SHOP = "crayolaindia.myshopify.com";
const KEYS = { accessToken: "shpat_0123456789abcdef" };
const NOW = new Date("2026-11-14T10:00:00.000Z");
const context = (over: Partial<CollectContext> = {}): CollectContext => ({ keys: KEYS, account: SHOP, cursor: {}, now: NOW, latestOrderAt: null, allowLocal: false, ...over });
const queryOf = (call: Call) => (call.body as { query: string; variables: Record<string, unknown> }).query;
const varsOf = (call: Call) => (call.body as { variables: Record<string, unknown> }).variables;
const page = <N>(nodes: N[], next: string | null = null) => ({ pageInfo: { hasNextPage: next !== null, endCursor: next }, nodes });
/** Most tests are about the orders, stock and costs; the order-sources read (its own report) is checked on its own below. */
const core = (jobs: { report: string }[]) => jobs.filter((job) => job.report !== "journeys" && job.report !== "drafts");

describe("the Shopify connector", () => {
  it("checks the key and says what it opens", async () => {
    const probe = (scopes: string[]): Reply => ({ body: { data: { shop: { name: "Crayola India", currencyCode: "INR", ianaTimezone: "Asia/Kolkata" }, currentAppInstallation: { accessScopes: scopes.map((handle) => ({ handle })) } } } });
    const good = fakeHttp(() => probe(["read_orders", "read_products", "read_inventory", "read_all_orders"]));
    const ok = await createShopifyConnector(good.http).verify(KEYS, SHOP, { allowLocal: false });
    expect(ok).toEqual({ ok: true, detail: "Connected to Crayola India (INR, Asia/Kolkata). It can read orders of any age." });
    expect(good.calls[0].url).toBe(`https://${SHOP}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`);
    expect(good.calls[0].headers["x-shopify-access-token"]).toBe(KEYS.accessToken);

    const limited = await createShopifyConnector(fakeHttp(() => probe(["read_orders", "read_products", "read_inventory"])).http).verify(KEYS, SHOP, { allowLocal: false });
    expect(limited).toMatchObject({ ok: true });
    expect((limited as { detail: string }).detail).toMatch(/last 60 days/);

    const missing = await createShopifyConnector(fakeHttp(() => probe(["read_orders"])).http).verify(KEYS, SHOP, { allowLocal: false });
    expect(missing).toMatchObject({ ok: false });
    expect((missing as { error: string }).error).toContain("read_products, read_inventory");
  });

  it("says a refused key is refused, without the key", async () => {
    const refused = await createShopifyConnector(fakeHttp(() => ({ status: 401 })).http).verify(KEYS, SHOP, { allowLocal: false });
    expect(refused).toMatchObject({ ok: false });
    expect(JSON.stringify(refused)).not.toContain(KEYS.accessToken);
  });

  it("reads everything on the first run: pages of orders, then stock and costs from one pass over the products", async () => {
    const { http, calls } = fakeHttp((call) => {
      const query = queryOf(call);
      if (query.includes("SyncOrders")) {
        return varsOf(call).after === null
          ? { body: { data: { orders: page([order({ id: "gid://shopify/Order/1", updatedAt: "2026-11-12T01:00:00Z" })], "c1") } } }
          : { body: { data: { orders: page([order({ id: "gid://shopify/Order/2", name: "#1002", updatedAt: "2026-11-13T09:30:00Z" })]) } } };
      }
      if (query.includes("SyncCatalog")) return { body: { data: { products: page([{ id: "gid://shopify/Product/5", title: "Vector", handle: "vector", status: "ACTIVE", productType: "Pens", vendor: "Parker", featuredImage: null, variants: { pageInfo: { hasNextPage: false }, nodes: [{ id: "gid://shopify/ProductVariant/50", sku: "PEN-1", title: "Default Title", price: "500.00", compareAtPrice: null }] } }]) } } };
      return { body: { data: { productVariants: page([variant()]) } } };
    });
    const jobs = await createShopifyConnector(http).collect(context({ latestOrderAt: new Date("2026-11-10T00:00:00Z") }));

    expect(core(jobs).map((job) => job.report)).toEqual(["orders", "inventory", "products", "catalog"]);
    expect(jobs[0]).toMatchObject({ source: "shopify", reportType: "orders", rows: 2, cursor: "2026-11-13T09:30:00Z" });
    expect(core(jobs)[1]).toMatchObject({ reportType: "inventory", rows: 1, cursor: NOW.toISOString() });
    expect(core(jobs)[2]).toMatchObject({ reportType: "products", rows: 1, cursor: NOW.toISOString() });
    expect(core(jobs)[3]).toMatchObject({ reportType: "catalog", rows: 1 });

    const orderCalls = calls.filter((call) => queryOf(call).includes("SyncOrders"));
    expect(orderCalls).toHaveLength(2);
    expect(varsOf(orderCalls[0])).toEqual({ query: "updated_at:>='2026-11-07T00:00:00.000Z'", after: null });
    expect(varsOf(orderCalls[1]).after).toBe("c1");
    expect(calls.filter((call) => queryOf(call).includes("SyncStock"))).toHaveLength(1);
    expect(calls.some((call) => queryOf(call).includes("SyncCosts"))).toBe(false);
  });

  it("starts a year back when the brand has no orders yet", async () => {
    const { http, calls } = fakeHttp((call) => (queryOf(call).includes("SyncOrders") ? { body: { data: { orders: page([]) } } } : { body: { data: { productVariants: page([]) } } }));
    await createShopifyConnector(http).collect(context());
    expect(varsOf(calls[0]).query).toBe("updated_at:>='2025-11-14T10:00:00.000Z'");
  });

  it("later reads only ask for what changed since the last one, a little earlier, and leave slow data alone", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { data: { orders: page([]) } } }));
    const cursor = { orders: "2026-11-14T09:00:00.000Z", inventory: "2026-11-14T08:00:00.000Z", products: "2026-11-14T08:00:00.000Z", catalog: "2026-11-14T08:00:00.000Z" };
    const jobs = await createShopifyConnector(http).collect(context({ cursor }));
    const orderCalls = calls.filter((call) => queryOf(call).includes("SyncOrders"));
    expect(orderCalls).toHaveLength(1);
    expect(varsOf(orderCalls[0]).query).toBe("updated_at:>='2026-11-14T08:50:00.000Z'");
    expect(core(jobs)).toHaveLength(1);
    // Nothing new: no rows, and the cursor stays where it was, so nothing is imported.
    expect(jobs[0]).toMatchObject({ report: "orders", rows: 0, cursor: "2026-11-14T09:00:00.000Z" });
  });

  const journeyNode = { id: "gid://shopify/Order/1", customerJourneySummary: { ready: true, daysToConversion: 2, firstVisit: { source: "instagram", sourceType: "AD", utmParameters: { source: "ig", medium: "paid_social", campaign: "festive" } }, lastVisit: { source: "direct", sourceType: null, utmParameters: null } } };

  it("reads how each recent order's buyer arrived, as its own report that starts 60 days back", async () => {
    const { http, calls } = fakeHttp((call) => (queryOf(call).includes("SyncJourneys") ? { body: { data: { orders: page([journeyNode, { id: "gid://shopify/Order/2", customerJourneySummary: null }]) } } } : queryOf(call).includes("SyncOrders") ? { body: { data: { orders: page([]) } } } : { body: { data: { productVariants: page([]) } } }));
    const jobs = await createShopifyConnector(http).collect(context());
    const journeys = jobs.find((job) => job.report === "journeys")!;
    expect(journeys.problem).toBeUndefined();
    expect(journeys.rows).toBe(1);
    expect(journeys.journeys![0]).toMatchObject({ orderId: "1", ready: true, daysToConversion: 2, first: { source: "instagram", utmSource: "ig", utmMedium: "paid_social", campaign: "festive" }, last: { source: "direct", utmSource: null } });
    expect(varsOf(calls.find((call) => queryOf(call).includes("SyncJourneys"))!).query).toBe("created_at:>='2026-09-15T10:00:00.000Z'");
  });

  it("never lets a failed order-sources read stop the orders: it fails alone, with its reason", async () => {
    const { http } = fakeHttp((call) => (queryOf(call).includes("SyncJourneys") ? { body: { errors: [{ message: "Field 'customerJourneySummary' doesn't exist on type 'Order'" }] } } : queryOf(call).includes("SyncOrders") ? { body: { data: { orders: page([order()]) } } } : { body: { data: { productVariants: page([]) } } }));
    const jobs = await createShopifyConnector(http).collect(context());
    expect(jobs.find((job) => job.report === "orders")).toMatchObject({ rows: 1 });
    expect(jobs.find((job) => job.report === "journeys")).toMatchObject({ rows: 0, problem: expect.stringContaining("Orders were still read") });
  });

  it("reads costs on their own when only they are due", async () => {
    const { http, calls } = fakeHttp((call) => (queryOf(call).includes("SyncOrders") ? { body: { data: { orders: page([]) } } } : { body: { data: { productVariants: page([variant()]) } } }));
    const cursor = { orders: "2026-11-14T09:00:00.000Z", inventory: "2026-11-14T08:00:00.000Z", products: "2026-11-13T08:00:00.000Z", catalog: "2026-11-14T08:00:00.000Z" };
    const jobs = await createShopifyConnector(http).collect(context({ cursor }));
    expect(core(jobs).map((job) => job.report)).toEqual(["orders", "products"]);
    expect(calls.some((call) => queryOf(call).includes("SyncCosts"))).toBe(true);
    expect(calls.some((call) => queryOf(call).includes("SyncStock"))).toBe(false);
  });

  it("waits and tries again when Shopify says it is being throttled", async () => {
    const { http, waits } = fakeHttp((call) =>
      call.n === 1 ? { body: { errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }] } } : queryOf(call).includes("SyncOrders") ? { body: { data: { orders: page([]) } } } : { body: { data: { productVariants: page([]) } } },
    );
    await createShopifyConnector(http).collect(context());
    expect(waits).toEqual([2000]);
  });

  it("flags a missing permission as needing a person, and other errors as plain failures", async () => {
    const denied = createShopifyConnector(fakeHttp(() => ({ body: { errors: [{ message: "Access denied for orders", extensions: { code: "ACCESS_DENIED" } }] } })).http);
    const error = (await denied.collect(context()).catch((caught) => caught)) as ConnectorError;
    expect(error).toBeInstanceOf(ConnectorError);
    expect(error.needsAttention).toBe(true);
    expect(error.message).toContain("Access denied for orders");

    const broken = createShopifyConnector(fakeHttp(() => ({ body: { errors: [{ message: "Something odd" }] } })).http);
    expect(((await broken.collect(context()).catch((caught) => caught)) as ConnectorError).needsAttention).toBe(false);
  });

  it("refuses to quietly drop lines of an order with more than 100", async () => {
    const huge = order({ lineItems: { pageInfo: { hasNextPage: true }, nodes: [] } });
    const { http } = fakeHttp(() => ({ body: { data: { orders: page([huge]) } } }));
    await expect(createShopifyConnector(http).collect(context())).rejects.toThrow(/more than 100 line items/);
  });

  it("reaches this computer instead of the internet only when it is allowed", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { data: { orders: page([]) } } }));
    await createShopifyConnector(http).collect(context({ account: "127.0.0.1:4010", allowLocal: true, cursor: { inventory: NOW.toISOString(), products: NOW.toISOString() } }));
    expect(calls[0].url).toBe(`http://127.0.0.1:4010/admin/api/${SHOPIFY_API_VERSION}/graphql.json`);
  });
});

// ── An app made in the Dev Dashboard: a Client ID and a Client secret instead of a token ──────────

describe("the Shopify connector with a Client ID and Client secret", () => {
  const CREDS = { clientId: "client-id-abc", clientSecret: "shpss_0123456789abcdef" };
  const MINTED = "shpat_minted0123456789";
  const TOKEN_URL = `https://${SHOP}/admin/oauth/access_token`;
  const probe = { data: { shop: { name: "Crayola India", currencyCode: "INR", ianaTimezone: "Asia/Kolkata" }, currentAppInstallation: { accessScopes: ["read_orders", "read_products", "read_inventory"].map((handle) => ({ handle })) } } };
  beforeEach(() => forgetMintedTokens());

  it("swaps the pair for a token, sends that token to Shopify, and asks only once for many requests", async () => {
    const { http, calls } = fakeHttp((call) => {
      if (call.url === TOKEN_URL) return { body: { access_token: MINTED, scope: "read_orders", expires_in: 86399 } };
      const query = queryOf(call);
      if (query.includes("SyncOrders")) return { body: { data: { orders: page([]) } } };
      return { body: { data: { productVariants: page([variant()]) } } };
    });
    await createShopifyConnector(http).collect(context({ keys: CREDS }));

    const tokenCalls = calls.filter((call) => call.url === TOKEN_URL);
    expect(tokenCalls).toHaveLength(1);
    expect(tokenCalls[0].method).toBe("POST");
    expect(tokenCalls[0].headers["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(tokenCalls[0].body).toEqual({ grant_type: "client_credentials", client_id: CREDS.clientId, client_secret: CREDS.clientSecret });
    const graphqlCalls = calls.filter((call) => call.url !== TOKEN_URL);
    expect(graphqlCalls.length).toBeGreaterThanOrEqual(2);
    for (const call of graphqlCalls) expect(call.headers["x-shopify-access-token"]).toBe(MINTED);
  });

  it("checks the pair like a token", async () => {
    const { http } = fakeHttp((call) => (call.url === TOKEN_URL ? { body: { access_token: MINTED, expires_in: 86399 } } : { body: probe }));
    expect(await createShopifyConnector(http).verify(CREDS, SHOP, { allowLocal: false })).toMatchObject({ ok: true });
  });

  it("accepts a write permission as the read permission it includes", async () => {
    const writes = { data: { ...probe.data, currentAppInstallation: { accessScopes: ["write_orders", "write_products", "write_inventory"].map((handle) => ({ handle })) } } };
    const { http } = fakeHttp((call) => (call.url === TOKEN_URL ? { body: { access_token: MINTED, expires_in: 86399 } } : { body: writes }));
    expect(await createShopifyConnector(http).verify(CREDS, SHOP, { allowLocal: false })).toMatchObject({ ok: true });
  });

  it("asks for a new token when the old one is about to run out, not before", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-14T10:00:00Z") });
    try {
      const { http, calls } = fakeHttp((call) => (call.url === TOKEN_URL ? { body: { access_token: MINTED, expires_in: 86399 } } : { body: probe }));
      const connector = createShopifyConnector(http);
      await connector.verify(CREDS, SHOP, { allowLocal: false });
      vi.setSystemTime(new Date("2026-11-15T09:00:00Z")); // 23 hours later: still good
      await connector.verify(CREDS, SHOP, { allowLocal: false });
      expect(calls.filter((call) => call.url === TOKEN_URL)).toHaveLength(1);
      vi.setSystemTime(new Date("2026-11-15T09:56:00Z")); // under five minutes left
      await connector.verify(CREDS, SHOP, { allowLocal: false });
      expect(calls.filter((call) => call.url === TOKEN_URL)).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("gets a fresh token once when Shopify refuses the one it has", async () => {
    let issued = 0;
    const { http, calls } = fakeHttp((call) => {
      if (call.url === TOKEN_URL) return { body: { access_token: issued++ === 0 ? "shpat_old000000000000" : MINTED, expires_in: 86399 } };
      return call.headers["x-shopify-access-token"] === MINTED ? { body: probe } : { status: 401 };
    });
    expect(await createShopifyConnector(http).verify(CREDS, SHOP, { allowLocal: false })).toMatchObject({ ok: true });
    expect(calls.filter((call) => call.url === TOKEN_URL)).toHaveLength(2);
  });

  it("explains a pair Shopify doesn't accept, without repeating either half", async () => {
    for (const reply of [{ status: 400, body: { error: "invalid_client", error_description: `Invalid client ${CREDS.clientSecret}` } }, { status: 401 }, { status: 403 }]) {
      forgetMintedTokens();
      const { http } = fakeHttp(() => reply);
      const result = await createShopifyConnector(http).verify(CREDS, SHOP, { allowLocal: false });
      expect(result).toMatchObject({ ok: false });
      const error = (result as { error: string }).error;
      expect(error).toMatch(/didn't give a token for this Client ID and Client secret/);
      expect(error).not.toContain(CREDS.clientSecret);
    }
  });

  it("says when the app and the store are in different organizations", async () => {
    const { http } = fakeHttp(() => ({ status: 400, body: { error: "shop_not_permitted", error_description: "Oauth error shop_not_permitted: Client credentials cannot be performed on this shop." } }));
    const error = (await createShopifyConnector(http).collect(context({ keys: CREDS })).catch((caught) => caught)) as ConnectorError;
    expect(error).toBeInstanceOf(ConnectorError);
    expect(error.needsAttention).toBe(true);
    expect(error.message).toMatch(/same Shopify organization/);
  });

  it("doesn't call a busy Shopify a wrong key", async () => {
    const { http } = fakeHttp(() => ({ status: 503 }));
    const error = (await createShopifyConnector(http).collect(context({ keys: CREDS })).catch((caught) => caught)) as ConnectorError;
    expect(error.needsAttention).toBe(false);
    expect(error.message).toMatch(/busy or having trouble/);
  });

  it("keeps the secret and the minted token out of anything Shopify says back", async () => {
    const { http } = fakeHttp((call) => (call.url === TOKEN_URL ? { body: { access_token: MINTED, expires_in: 86399 } } : { status: 400, body: { error: `bad ${MINTED} and ${CREDS.clientSecret}` } }));
    const error = (await createShopifyConnector(http).collect(context({ keys: CREDS })).catch((caught) => caught)) as ConnectorError;
    expect(error.message).not.toContain(MINTED);
    expect(error.message).not.toContain(CREDS.clientSecret);
  });
});

describe("ordersCsv: what a checkout app wrote on the order", () => {
  it("passes on the tags and how it was paid, and none of the buyer's device details", () => {
    const { csv } = ordersCsv([
      order({
        paymentGatewayNames: [],
        tags: ["COD", "GoKwik", "ORDER_CONFIRMED"],
        customAttributes: [{ key: "customer_ip", value: "203.0.113.9" }, { key: "user_agent", value: "Mozilla" }, { key: "Payment_Method", value: "Cash on Delivery" }, { key: "Payment_Sub_Method", value: "COD" }, { key: "cart_token", value: "tok" }],
      }),
    ]);
    const [first, second] = read(csv);
    expect(first.Tags).toBe("COD, GoKwik, ORDER_CONFIRMED");
    expect(first["Note Attributes"]).toBe("Payment_Method: Cash on Delivery\nPayment_Sub_Method: COD");
    expect(first["Payment Method"]).toBe("");
    expect(second.Tags).toBe("");
    expect(csv).not.toContain("203.0.113.9");
    expect(csv).not.toContain("Mozilla");
    expect(csv).not.toContain("tok");
  });
  it("reads draft orders apart, without any customer detail", async () => {
    const draft = { id: "gid://shopify/DraftOrder/7", name: "#D7", status: "OPEN", createdAt: "2026-12-01T05:00:00Z", updatedAt: "2026-12-02T05:00:00Z", completedAt: null, invoiceSentAt: null, tags: ["whatsapp"], subtotalPriceSet: { shopMoney: { amount: "1000.00" } }, totalDiscountsSet: { shopMoney: { amount: "100.00" } }, totalPriceSet: { shopMoney: { amount: "900.00" } }, order: null };
    const { http } = fakeHttp((call) => (queryOf(call).includes("SyncDrafts") ? { body: { data: { draftOrders: page([draft]) } } } : queryOf(call).includes("SyncOrders") ? { body: { data: { orders: page([]) } } } : queryOf(call).includes("SyncJourneys") ? { body: { data: { orders: page([]) } } } : { body: { data: { productVariants: page([]) } } }));
    const jobs = await createShopifyConnector(http).collect(context({}));
    const drafts = jobs.find((job) => job.report === "drafts")!;
    expect(drafts.problem).toBeUndefined();
    expect(drafts.drafts).toEqual([expect.objectContaining({ id: "7", name: "#D7", status: "OPEN", total: 900, discount: 100, orderId: null, tags: "whatsapp" })]);
  });

  it("says so, and still reads orders, when the key may not read draft orders", async () => {
    const { http } = fakeHttp((call) => (queryOf(call).includes("SyncDrafts") ? { body: { errors: [{ message: "Access denied for draftOrders field." }] } } : queryOf(call).includes("SyncOrders") ? { body: { data: { orders: page([order()]) } } } : queryOf(call).includes("SyncJourneys") ? { body: { data: { orders: page([]) } } } : { body: { data: { productVariants: page([]) } } }));
    const jobs = await createShopifyConnector(http).collect(context({}));
    expect(jobs.find((job) => job.report === "drafts")).toMatchObject({ rows: 0, problem: expect.stringContaining("read_draft_orders") });
    expect(jobs[0]).toMatchObject({ report: "orders" });
  });
});
