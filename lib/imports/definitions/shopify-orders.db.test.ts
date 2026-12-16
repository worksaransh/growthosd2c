// Pushes a sample Shopify export through the real import pipeline into a throwaway business and checks what landed
// against figures computed straight from the generated orders, then checks that rollbacks put things back exactly.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { generateOrders, shopifyCsv, type SampleOrder } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { ordersCsv } from "@/lib/connections/shopify";
import { runImport } from "@/lib/imports/jobs";
import { blankOnLaterRows, dropColumn, moveLaterRowsToEnd } from "@/tests/db/csv";
import { createTenant, importFile, rollback, type PipelineResult, type Tenant } from "@/tests/db/harness";

const { orders } = generateOrders();
const csv = shopifyCsv(orders);
const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
const FILE = { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv" } as const;

async function totals(businessId: string) {
  const [row] = await db.$queryRaw<{ orders: number; total: number; discount: number; refunded: number; items: number; units: number; gross: number; cancelled: number }[]>`
    SELECT COUNT(*)::int AS orders,
           COALESCE(SUM(o.total), 0)::float8 AS total,
           COALESCE(SUM(o.discount_total), 0)::float8 AS discount,
           COALESCE(SUM(o.refunded_total), 0)::float8 AS refunded,
           COUNT(*) FILTER (WHERE o.cancelled_at IS NOT NULL)::int AS cancelled,
           (SELECT COUNT(*) FROM order_items i JOIN orders x ON x.id = i.order_id WHERE x.business_id = ${businessId})::int AS items,
           (SELECT COALESCE(SUM(i.quantity), 0) FROM order_items i JOIN orders x ON x.id = i.order_id WHERE x.business_id = ${businessId})::int AS units,
           (SELECT COALESCE(SUM(i.unit_price * i.quantity), 0) FROM order_items i JOIN orders x ON x.id = i.order_id WHERE x.business_id = ${businessId})::float8 AS gross
    FROM orders o WHERE o.business_id = ${businessId}`;
  return row;
}

describe("Shopify orders importer, against the database", () => {
  let tenant: Tenant;
  let first: PipelineResult;

  beforeAll(async () => {
    tenant = await createTenant("shopify-orders");
    first = await importFile(tenant, { ...FILE, content: csv });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("loads every order and line item, and reports them as created", async () => {
    const lineItems = orders.reduce((n, order) => n + order.lines.length, 0);
    expect(first.summary.validRows).toBe(lineItems);
    expect(first.summary.invalidRows).toBe(0);
    expect(first.summary.imported).toMatchObject({ created: orders.length, updated: 0, skipped: 0 });
    expect(first.summary.imported?.problems).toBeUndefined();

    const t = await totals(tenant.businessId);
    expect(t.orders).toBe(orders.length);
    expect(t.items).toBe(lineItems);
  });

  it("keeps the money exact", async () => {
    const t = await totals(tenant.businessId);
    expect(t.total).toBeCloseTo(sum(orders.map((o) => o.total)), 2);
    expect(t.discount).toBeCloseTo(sum(orders.map((o) => o.discount)), 2);
    expect(t.refunded).toBeCloseTo(sum(orders.map((o) => o.refunded)), 2);
    expect(t.gross).toBeCloseTo(sum(orders.flatMap((o) => o.lines.map((l) => l.unitPrice * l.quantity))), 2);
    expect(t.units).toBe(orders.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.quantity, 0), 0));
    expect(t.cancelled).toBe(orders.filter((o) => o.cancelledAt).length);
  });

  it("stores when, how and where each order was placed", async () => {
    const sample = orders[100];
    const order = await db.order.findFirstOrThrow({ where: { businessId: tenant.businessId, orderNumber: `#${sample.number}` }, include: { items: true, customer: true } });
    expect(order.orderDate.toISOString()).toBe(sample.createdAt.toISOString());
    expect(order.paymentType).toBe(sample.paymentType);
    expect(order.paymentMethod).toBe(sample.paymentMethod);
    expect(order.shippingCity).toBe(sample.customer.city.city);
    expect(order.shippingState).toBe(sample.customer.city.state);
    expect(order.shippingPincode).toBe(String(sample.customer.city.pincode)); // the apostrophe Shopify adds is gone
    expect(order.financialStatus).toBe(sample.financialStatus);
    expect(order.items.map((i) => i.sku).sort()).toEqual(sample.lines.map((l) => l.product.sku).sort());
    expect(order.items.every((i) => i.title && i.title.length > 0)).toBe(true);
    expect(order.customer?.email).toBe(sample.customer.email);
    expect(order.customer?.name).toBe(sample.customer.name);
    expect(order.createdByImportId).toBe(first.importId);
  });

  it("works out each customer's first order", async () => {
    const earliest = new Map<string, Date>();
    for (const order of orders) {
      const known = earliest.get(order.customer.key);
      if (!known || order.createdAt < known) earliest.set(order.customer.key, order.createdAt);
    }
    const rows = await db.customer.findMany({ where: { businessId: tenant.businessId }, select: { shopifyCustomerId: true, firstOrderAt: true } });
    expect(rows).toHaveLength(earliest.size);
    for (const row of rows) expect(row.firstOrderAt?.toISOString()).toBe(earliest.get(row.shopifyCustomerId)!.toISOString());
  });

  it("records the import's date range and marks Shopify as having data", async () => {
    const row = await db.import.findUniqueOrThrow({ where: { id: first.importId }, include: { dataSource: true } });
    expect(row.status).toBe("complete");
    expect(row.newCount).toBe(orders.length);
    expect(row.dateRangeStart?.toISOString().slice(0, 10)).toBe(istDay(orders[0].createdAt));
    expect(row.dateRangeEnd?.toISOString().slice(0, 10)).toBe(istDay(orders[orders.length - 1].createdAt));
    expect(row.dataSource.lastImportAt).not.toBeNull();
  });

  describe("importing again", () => {
    // The same orders with some changed: the first 40 cancelled, the next 40 refunded, as a later export would show.
    const changed: SampleOrder[] = orders.map((order, i) =>
      i < 40
        ? { ...order, cancelledAt: new Date(order.createdAt.getTime() + 3_600_000), financialStatus: "voided" as const, refunded: 0 }
        : i < 80
          ? { ...order, financialStatus: "refunded" as const, refunded: order.total }
          : order,
    );
    let second: PipelineResult;
    let before: Awaited<ReturnType<typeof totals>>;

    it("skip_existing leaves every order alone", async () => {
      before = await totals(tenant.businessId);
      const skipped = await importFile(tenant, { ...FILE, fileName: "SAMPLE-skip.csv", content: shopifyCsv(changed), strategy: "skip_existing" });
      expect(skipped.summary.imported).toMatchObject({ created: 0, updated: 0, skipped: orders.length });
      expect(await totals(tenant.businessId)).toEqual(before);
    });

    it("update_existing changes the orders that differ, in place, without duplicates", async () => {
      second = await importFile(tenant, { ...FILE, fileName: "SAMPLE-changed.csv", content: shopifyCsv(changed), strategy: "update_existing" });
      expect(second.summary.imported).toMatchObject({ created: 0, updated: orders.length });
      const after = await totals(tenant.businessId);
      expect(after.orders).toBe(before.orders);
      expect(after.items).toBe(before.items);
      expect(after.cancelled).toBe(before.cancelled + changed.filter((o, i) => i < 40 && !orders[i].cancelledAt).length);
      expect(after.refunded).toBeCloseTo(sum(changed.map((o) => o.refunded)), 2);
    });

    it("rolling that import back puts every changed order exactly as it was", async () => {
      await rollback(tenant, second.importId);
      const restored = await totals(tenant.businessId);
      expect(restored).toEqual(before);
      const sample = await db.order.findFirstOrThrow({ where: { businessId: tenant.businessId, orderNumber: `#${orders[10].number}` }, include: { items: true } });
      expect(sample.cancelledAt?.toISOString() ?? null).toBe(orders[10].cancelledAt?.toISOString() ?? null);
      expect(sample.items).toHaveLength(orders[10].lines.length);
      expect(await db.importEffect.count({ where: { importId: second.importId } })).toBe(0);
    });
  });

  it("rolling the first import back removes every order, item and customer it created", async () => {
    await rollback(tenant, first.importId);
    expect(await db.order.count({ where: { businessId: tenant.businessId } })).toBe(0);
    expect(await db.orderItem.count({ where: { order: { businessId: tenant.businessId } } })).toBe(0);
    expect(await db.customer.count({ where: { businessId: tenant.businessId } })).toBe(0);
    expect(await db.importEffect.count({ where: { importId: first.importId } })).toBe(0);
    expect((await db.import.findUniqueOrThrow({ where: { id: first.importId } })).status).toBe("rolled_back");
    const source = await db.dataSource.findFirstOrThrow({ where: { businessId: tenant.businessId, type: "shopify" } });
    // Later imports (the skipped and the rolled-back ones) loaded nothing that is still there, but they did complete.
    expect(source).toBeTruthy();
  });
});

describe("one order named by its id in one export and by its number in another", () => {
  let tenant: Tenant;
  const subset = orders.slice(0, 120);
  const withIds = shopifyCsv(subset);
  const numberOnly = dropColumn(withIds, "Id");
  const count = (businessId: string) => db.order.count({ where: { businessId } });
  const keyOf = async (businessId: string) => (await db.order.findFirstOrThrow({ where: { businessId, orderNumber: `#${subset[0].number}` } })).shopifyOrderId;

  beforeAll(async () => {
    tenant = await createTenant("shopify-identity");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("is stored once, whichever way an export names it, and takes the id when a file has it", async () => {
    await importFile(tenant, { ...FILE, fileName: "no-id-first.csv", content: numberOnly });
    expect(await count(tenant.businessId)).toBe(subset.length);
    expect(await keyOf(tenant.businessId)).toBe(`#${subset[0].number}`);

    const withId = await importFile(tenant, { ...FILE, fileName: "with-id.csv", content: withIds });
    expect(withId.summary.imported).toMatchObject({ created: 0, updated: subset.length });
    expect(await count(tenant.businessId)).toBe(subset.length); //  not twice the orders
    expect(await keyOf(tenant.businessId)).toBe(subset[0].id); //   the id replaces the number as the key

    // Rolling that import back puts the number key back, as it was.
    await rollback(tenant, withId.importId);
    expect(await keyOf(tenant.businessId)).toBe(`#${subset[0].number}`);
    expect(await count(tenant.businessId)).toBe(subset.length);

    await importFile(tenant, { ...FILE, fileName: "with-id-again.csv", content: withIds });
    await importFile(tenant, { ...FILE, fileName: "no-id-again.csv", content: numberOnly });
    expect(await count(tenant.businessId)).toBe(subset.length); //  still once each, in either order
    expect(await keyOf(tenant.businessId)).toBe(subset[0].id); //   and the id is not given back up
  });
});

describe("exports that are not as tidy as the generated one", () => {
  it("keeps an order together when its id is filled on only the first of its rows", async () => {
    const tenant = await createTenant("shopify-first-row-id");
    try {
      const subset = orders.slice(0, 150);
      const result = await importFile(tenant, { ...FILE, fileName: "first-row-ids.csv", content: blankOnLaterRows(shopifyCsv(subset), "Id", "Name") });
      expect(result.summary.imported).toMatchObject({ created: subset.length, updated: 0 });
      expect(result.summary.imported?.problems).toBeUndefined();
      expect(await db.order.count({ where: { businessId: tenant.businessId } })).toBe(subset.length); // no phantom orders
      expect(await db.orderItem.count({ where: { order: { businessId: tenant.businessId } } })).toBe(subset.reduce((n, o) => n + o.lines.length, 0));
    } finally {
      await tenant.dispose();
    }
  });

  it("loses no line item when an order's rows are far apart in the file (here, in different chunks)", async () => {
    const tenant = await createTenant("shopify-scattered");
    try {
      const multi = orders.find((order) => order.lines.length >= 2)!;
      const scattered = moveLaterRowsToEnd(csv, "Name", `#${multi.number}`);
      await importFile(tenant, { ...FILE, fileName: "scattered.csv", content: scattered });
      const stored = await db.order.findFirstOrThrow({ where: { businessId: tenant.businessId, orderNumber: `#${multi.number}` }, include: { items: true } });
      expect(stored.items).toHaveLength(multi.lines.length);
      expect(await db.order.count({ where: { businessId: tenant.businessId } })).toBe(orders.length);
      expect(await db.orderItem.count({ where: { order: { businessId: tenant.businessId } } })).toBe(orders.reduce((n, o) => n + o.lines.length, 0));
    } finally {
      await tenant.dispose();
    }
  });

  it("is safe to run again after a restart: what the first attempt committed is taken back, nothing is added twice", async () => {
    const tenant = await createTenant("shopify-restart");
    try {
      const subset = orders.slice(0, 200);
      const run = await importFile(tenant, { ...FILE, fileName: "restart.csv", content: shopifyCsv(subset) });
      const before = await totals(tenant.businessId);
      await runImport(run.importId); // what the worker does after a crash: the same import again, its first attempt's rows already in
      expect(await totals(tenant.businessId)).toEqual(before);
      const again = await db.import.findUniqueOrThrow({ where: { id: run.importId } });
      expect(again.newCount).toBe(subset.length); // counted from a clean start, not as "already there"
      expect(again.updatedCount).toBe(0);
    } finally {
      await tenant.dispose();
    }
  });
});

describe("rolling imports back in the wrong order", () => {
  it("refuses while a later import has changed the same orders, and allows it once that one is undone", async () => {
    const tenant = await createTenant("rollback-order");
    try {
      const subset = orders.slice(0, 60);
      const a = await importFile(tenant, { ...FILE, fileName: "a.csv", content: shopifyCsv(subset) });
      const b = await importFile(tenant, {
        ...FILE,
        fileName: "b.csv",
        content: shopifyCsv(subset.map((order, i) => (i < 10 ? { ...order, financialStatus: "refunded" as const, refunded: order.total } : order))),
        strategy: "update_existing",
      });
      const before = await totals(tenant.businessId);

      await expect(rollback(tenant, a.importId)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("b.csv") });
      expect(await totals(tenant.businessId)).toEqual(before); // nothing was undone
      expect((await db.import.findUniqueOrThrow({ where: { id: a.importId } })).status).toBe("complete");

      await rollback(tenant, b.importId);
      await rollback(tenant, a.importId);
      expect(await db.order.count({ where: { businessId: tenant.businessId } })).toBe(0);
    } finally {
      await tenant.dispose();
    }
  });

  it("lets an import be rolled back when the later ones touched different orders", async () => {
    const tenant = await createTenant("rollback-independent");
    try {
      const a = await importFile(tenant, { ...FILE, fileName: "first-half.csv", content: shopifyCsv(orders.slice(0, 30)) });
      await importFile(tenant, { ...FILE, fileName: "second-half.csv", content: shopifyCsv(orders.slice(30, 60)) });
      await rollback(tenant, a.importId);
      expect(await db.order.count({ where: { businessId: tenant.businessId } })).toBe(30); // the second file's orders are still there
    } finally {
      await tenant.dispose();
    }
  });
});

describe("an order with the same item on two lines", () => {
  // From a real export: a gift set bought twice sits on two identical lines, each with its own personalization charge. Both lines are real:
  // the order's own subtotal only adds up with both. They used to be dropped as "duplicate rows", understating revenue and units.
  const money = (amount: string) => ({ shopMoney: { amount } });
  const line = (name: string, sku: string | null, price: string) => ({ name, sku, quantity: 1, originalUnitPriceSet: money(price), totalDiscountSet: money("0.00") });
  const order = (n: number, lines: ReturnType<typeof line>[], subtotal: string, total: string) => ({
    id: `gid://shopify/Order/${7000 + n}`,
    name: `#${7000 + n}`,
    createdAt: "2026-11-02T05:38:10Z",
    updatedAt: "2026-11-02T06:00:00Z",
    cancelledAt: null,
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    currencyCode: "INR",
    email: `repeat${n}@example.com`,
    phone: null,
    sourceName: "web",
    paymentGatewayNames: ["PayU"],
    discountCodes: [],
    subtotalPriceSet: money(subtotal),
    totalShippingPriceSet: money("99.00"),
    totalTaxSet: money("0.00"),
    totalPriceSet: money(total),
    totalDiscountsSet: money("0.00"),
    totalRefundedSet: money("0.00"),
    shippingAddress: { name: "Asha Rao", city: "Pune", province: "Maharashtra", zip: "411001", phone: null },
    billingAddress: { name: "Asha Rao" },
    transactions: [],
    lineItems: { pageInfo: { hasNextPage: false }, nodes: lines },
  });
  const repeated = order(1, [line("Personalization Charge", null, "250.00"), line("Jotter Gift Set", "JOT-1", "829.00"), line("Jotter Gift Set", "JOT-1", "829.00")], "1908.00", "2007.00");
  const single = order(2, [line("Beta Gift Set", "BET-1", "539.00")], "539.00", "638.00");
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("shopify-repeated-lines");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("loads every line, and the lines add up to the order's own subtotal", async () => {
    const result = await importFile(tenant, { ...FILE, fileName: "repeated-lines.csv", content: ordersCsv([repeated, single]).csv });
    expect(result.summary.duplicateRows ?? 0).toBe(0);
    expect(result.summary.imported).toMatchObject({ created: 2, updated: 0 });
    const rows = await db.$queryRaw<{ order_number: string; lines: number; units: number; gross: number; subtotal: number }[]>`
      SELECT o.order_number, COUNT(i.id)::int AS lines, COALESCE(SUM(i.quantity), 0)::int AS units,
             COALESCE(SUM(i.unit_price * i.quantity), 0)::float8 AS gross, o.subtotal::float8 AS subtotal
      FROM orders o LEFT JOIN order_items i ON i.order_id = o.id WHERE o.business_id = ${tenant.businessId}
      GROUP BY o.id ORDER BY o.order_number`;
    expect(rows).toEqual([
      { order_number: "#7001", lines: 3, units: 3, gross: 1908, subtotal: 1908 },
      { order_number: "#7002", lines: 1, units: 1, gross: 539, subtotal: 539 },
    ]);
  });

  it("is safe to import again: nothing is added twice", async () => {
    await importFile(tenant, { ...FILE, fileName: "repeated-lines-again.csv", content: ordersCsv([repeated, single]).csv.replace("Personalization Charge", "Personalisation Charge") });
    const [row] = await db.$queryRaw<{ items: number }[]>`SELECT COUNT(*)::int AS items FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.business_id = ${tenant.businessId}`;
    expect(row.items).toBe(4);
  });
});

describe("customers: one person, never two people merged on a guess", () => {
  const money = (amount: string) => ({ shopMoney: { amount } });
  const order = (n: number, email: string | null, phone: string | null) => ({
    id: `gid://shopify/Order/${8000 + n}`,
    name: `#${8000 + n}`,
    createdAt: `2026-11-0${Math.min(n, 9)}T05:38:10Z`,
    updatedAt: "2026-11-09T06:00:00Z",
    cancelledAt: null,
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    currencyCode: "INR",
    email,
    phone,
    sourceName: "web",
    paymentGatewayNames: ["PayU"],
    discountCodes: [],
    subtotalPriceSet: money("500.00"),
    totalShippingPriceSet: money("0.00"),
    totalTaxSet: money("0.00"),
    totalPriceSet: money("500.00"),
    totalDiscountsSet: money("0.00"),
    totalRefundedSet: money("0.00"),
    shippingAddress: { name: "Buyer", city: "Pune", province: "Maharashtra", zip: "411001", phone },
    billingAddress: { name: "Buyer" },
    transactions: [],
    lineItems: { pageInfo: { hasNextPage: false }, nodes: [{ name: "Pen", sku: "PEN-1", quantity: 1, originalUnitPriceSet: money("500.00"), totalDiscountSet: money("0.00") }] },
  });
  const customerOf = async (businessId: string, number: number) => {
    const row = await db.order.findFirstOrThrow({ where: { businessId, orderNumber: `#${8000 + number}` }, select: { customer: { select: { shopifyCustomerId: true } } } });
    return row.customer?.shopifyCustomerId ?? null;
  };
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("shopify-customers");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("puts a phone-only order with the one email customer who has that number, and keeps strangers apart", async () => {
    const result = await importFile(tenant, {
      ...FILE,
      fileName: "customers-1.csv",
      content: ordersCsv([
        order(1, "asha@gmail.com", "+91 98123 45678"), // Asha, with her email
        order(2, null, "098123-45678"), //                 the same number, no email: Asha again
        order(3, null, "9800000003"), //                   a number nobody else has: its own customer
        order(4, "n/a", "9811111114"), //                  a placeholder email: the phone is used
        order(5, null, "9999999999"), //                   a made-up number: no customer (never shared)
        order(6, "no email", "9999999999"), //             another made-up number: no customer either
        order(7, "g@gmail.com", "9822222227"), //          two email customers share one number...
        order(8, "h@gmail.com", "9822222227"),
        order(9, null, "9822222227"), //                   ...so a phone-only order isn't given to either
      ]).csv,
    });
    expect(result.summary.imported).toMatchObject({ created: 9 });
    const id = tenant.businessId;
    expect(await customerOf(id, 1)).toBe("email:asha@gmail.com");
    expect(await customerOf(id, 2)).toBe("email:asha@gmail.com");
    expect(await customerOf(id, 3)).toBe("phone:9800000003");
    expect(await customerOf(id, 4)).toBe("phone:9811111114");
    expect(await customerOf(id, 5)).toBeNull();
    expect(await customerOf(id, 6)).toBeNull();
    expect(await customerOf(id, 7)).toBe("email:g@gmail.com");
    expect(await customerOf(id, 8)).toBe("email:h@gmail.com");
    expect(await customerOf(id, 9)).toBe("phone:9822222227");
    expect(await db.customer.count({ where: { businessId: id } })).toBe(6); // asha, 9800000003, 9811111114, g, h, 9822222227
  });

  it("links to a customer found in the database too, not only in the same file", async () => {
    const id = tenant.businessId;
    await importFile(tenant, { ...FILE, fileName: "customers-2.csv", content: ordersCsv([order(10, null, "+91 98123 45678")]).csv });
    expect(await customerOf(id, 10)).toBe("email:asha@gmail.com");
    expect(await db.customer.count({ where: { businessId: id } })).toBe(6); // no new customer
  });

  it("doesn't merge a phone-only order into an email customer when the number already has a customer of its own", async () => {
    const id = tenant.businessId;
    // 9800000003 has a phone customer from the first import; a customer with an email now gives the same number: ambiguous, so nothing is guessed.
    await importFile(tenant, { ...FILE, fileName: "customers-3.csv", content: ordersCsv([order(11, "ravi@gmail.com", "9800000003"), order(12, null, "9800000003")]).csv });
    expect(await customerOf(id, 11)).toBe("email:ravi@gmail.com");
    expect(await customerOf(id, 12)).toBe("phone:9800000003");
  });
});
