// Shopify's "Export orders" CSV. One row per line item: the order's own columns (date, totals, status, address) are
// filled on the order's first row and left blank on the rest, so rows are grouped by order before anything is read
// from them. The column names below are Shopify's own; the mapping step is the safety net for an export that differs.
import { Prisma } from "@/generated/prisma/client";
import { instantOf } from "../date-time";
import { Ledger, chunk, clearEffects, effectsOf, snapshot } from "../ledger";
import type { FieldDef, ImportDefinition, LoadProblem, MappedRecord, NormalizeContext, NormalizeResult, NormalizeRow, ParsedDate } from "../types";

export const ORDER_FIELDS: FieldDef[] = [
  { key: "order_name", label: "Order number", type: "string", required: true, aliases: ["name", "order", "order name", "order number", "order no"] },
  { key: "order_id", label: "Order ID", type: "id", aliases: ["id", "order id", "shopify order id"] },
  { key: "created_at", label: "Order date", type: "datetime", aliases: ["created at", "order date", "date", "processed at"] },
  { key: "email", label: "Customer email", type: "string", aliases: ["email", "customer email", "billing email", "contact email"] },
  { key: "phone", label: "Customer phone", type: "string", aliases: ["phone", "shipping phone", "billing phone", "customer phone"] },
  { key: "customer_name", label: "Customer name", type: "string", aliases: ["shipping name", "billing name", "customer name"] },
  { key: "financial_status", label: "Payment status", type: "string", aliases: ["financial status", "payment status"] },
  { key: "fulfillment_status", label: "Fulfillment status", type: "string", aliases: ["fulfillment status", "fulfilment status"] },
  { key: "currency", label: "Currency", type: "string", aliases: ["currency"] },
  { key: "subtotal", label: "Subtotal", type: "currency", aliases: ["subtotal", "sub total"] },
  { key: "shipping", label: "Shipping charged", type: "currency", aliases: ["shipping", "shipping total", "shipping charges"] },
  { key: "taxes", label: "Taxes", type: "currency", aliases: ["taxes", "tax", "total tax", "gst"] },
  { key: "total", label: "Order total", type: "currency", aliases: ["total", "order total", "grand total"] },
  { key: "discount_code", label: "Discount code", type: "string", aliases: ["discount code", "discount codes", "coupon", "coupon code"] },
  { key: "discount_amount", label: "Discount amount", type: "currency", aliases: ["discount amount", "total discount", "discounts"] },
  { key: "payment_method", label: "Payment method", type: "string", aliases: ["payment method", "payment gateway", "payment gateway names", "gateway"] },
  { key: "refunded_amount", label: "Refunded amount", type: "currency", aliases: ["refunded amount", "total refunded", "refund amount"] },
  { key: "cancelled_at", label: "Cancelled at", type: "datetime", aliases: ["cancelled at", "canceled at", "cancel date"] },
  { key: "source", label: "Sales channel", type: "string", aliases: ["source", "sales channel", "channel"] },
  { key: "shipping_city", label: "Shipping city", type: "string", aliases: ["shipping city", "city"] },
  { key: "shipping_state", label: "Shipping state", type: "string", aliases: ["shipping province name", "shipping province", "shipping state", "state"] },
  { key: "shipping_pincode", label: "Shipping pincode", type: "string", aliases: ["shipping zip", "shipping pincode", "shipping postal code", "pincode", "zip"] },
  { key: "item_quantity", label: "Item quantity", type: "integer", required: true, nonNegative: true, aliases: ["lineitem quantity", "quantity", "qty"] },
  { key: "item_name", label: "Item name", type: "string", aliases: ["lineitem name", "item name", "product name", "product"] },
  { key: "item_price", label: "Item price", type: "currency", nonNegative: true, aliases: ["lineitem price", "item price", "unit price", "price"] },
  { key: "item_sku", label: "Item SKU", type: "string", aliases: ["lineitem sku", "item sku", "sku"] },
  { key: "item_discount", label: "Item discount", type: "currency", aliases: ["lineitem discount", "item discount"] },
];

// ── Reading rows ───────────────────────────────────────────────────────────────────────────────

export type PaymentType = "cod" | "prepaid" | "unknown";

/** Cash on delivery versus paid up front, from the gateway text Shopify prints ("Cash on Delivery (COD)", "PayU", "Razorpay"...). */
export function classifyPayment(method: string | null): PaymentType {
  const text = method?.trim().toLowerCase() ?? "";
  if (text === "") return "unknown";
  return /\bcod\b|cash on delivery|pay on delivery|cash\b/.test(text) ? "cod" : "prepaid";
}

/** Shopify prefixes values that look like numbers (zip codes, phone numbers) with an apostrophe so Excel keeps them as text. */
export function cleanText(value: string | null): string | null {
  const text = value?.replace(/^'+/, "").trim() ?? "";
  return text === "" ? null : text;
}

/** Who the buyer is, as a stable key: the email, else the phone number. Orders with neither stay anonymous. */
export function customerKeyOf(email: string | null, phone: string | null): string | null {
  const mail = email?.trim().toLowerCase();
  if (mail) return `email:${mail}`;
  const digits = phone?.replace(/\D/g, "") ?? "";
  return digits.length >= 8 ? `phone:${digits.slice(-10)}` : null;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type OrderItemDraft = { sku: string | null; title: string | null; quantity: number; unitPrice: number; discountAmount: number; total: number };

export type OrderDraft = {
  /** What identifies the order in Shopify: its numeric id when the export has one, else its number. */
  key: string;
  orderNumber: string;
  firstRow: number;
  customerKey: string | null;
  email: string | null;
  phone: string | null;
  customerName: string | null;
  orderDate: Date;
  cancelledAt: Date | null;
  financialStatus: string;
  fulfillmentStatus: string;
  currency: string;
  subtotal: number;
  discountTotal: number;
  shippingTotal: number;
  taxTotal: number;
  total: number;
  refundedTotal: number;
  sourceChannel: string | null;
  paymentMethod: string | null;
  paymentType: PaymentType;
  shippingCity: string | null;
  shippingState: string | null;
  shippingPincode: string | null;
  discountCodes: string | null;
  items: OrderItemDraft[];
};

const text = (record: MappedRecord, key: string): string | null => {
  const value = record[key];
  if (value === null || value === undefined) return null;
  return typeof value === "object" ? value.date : String(value);
};
const money = (record: MappedRecord, key: string): number | null => {
  const value = record[key];
  return typeof value === "number" ? value : null;
};
const moment = (record: MappedRecord, key: string): ParsedDate | null => {
  const value = record[key];
  return value !== null && typeof value === "object" ? value : null;
};

/**
 * Turns rows (one per line item) into orders. Each order-level column is read from the first row of the order that has
 * it, so it makes no difference whether Shopify repeated it on every row or only on the first.
 */
export function buildOrderDrafts(rows: NormalizeRow[], timeZone: string): { drafts: OrderDraft[]; problems: LoadProblem[] } {
  const groups = new Map<string, NormalizeRow[]>();
  for (const row of rows) {
    const key = text(row.record, "order_id") ?? text(row.record, "order_name");
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }

  const drafts: OrderDraft[] = [];
  const problems: LoadProblem[] = [];

  for (const [key, group] of groups) {
    const firstRow = group[0].rowNumber;
    const pick = <T>(read: (record: MappedRecord) => T | null): T | null => {
      for (const { record } of group) {
        const value = read(record);
        if (value !== null) return value;
      }
      return null;
    };
    const pickText = (field: string) => pick((record) => cleanText(text(record, field)));
    const pickMoney = (field: string) => pick((record) => money(record, field));

    const created = pick((record) => moment(record, "created_at"));
    if (!created) {
      problems.push({ row: firstRow, message: `Order ${key} has no order date on any of its rows, so it was left out.` });
      continue;
    }

    const items: OrderItemDraft[] = [];
    for (const { record } of group) {
      const quantity = money(record, "item_quantity");
      if (quantity === null) continue;
      const title = cleanText(text(record, "item_name"));
      const sku = cleanText(text(record, "item_sku"));
      const unitPrice = money(record, "item_price") ?? 0;
      const discountAmount = money(record, "item_discount") ?? 0;
      if (title === null && sku === null && unitPrice === 0) continue; // a row that only carries order-level columns
      items.push({ sku, title, quantity, unitPrice, discountAmount, total: round2(unitPrice * quantity - discountAmount) });
    }
    if (items.length === 0) {
      problems.push({ row: firstRow, message: `Order ${key} has no line items, so it was left out.` });
      continue;
    }

    const itemsTotal = round2(items.reduce((sum, item) => sum + item.total, 0));
    const itemDiscounts = round2(items.reduce((sum, item) => sum + item.discountAmount, 0));
    const subtotal = pickMoney("subtotal") ?? itemsTotal;
    const shippingTotal = pickMoney("shipping") ?? 0;
    const email = pickText("email");
    const phone = pickText("phone");
    const paymentMethod = pickText("payment_method");
    const cancelled = pick((record) => moment(record, "cancelled_at"));

    drafts.push({
      key,
      orderNumber: pickText("order_name") ?? key,
      firstRow,
      customerKey: customerKeyOf(email, phone),
      email: email?.toLowerCase() ?? null,
      phone,
      customerName: pickText("customer_name"),
      orderDate: instantOf(created, timeZone),
      cancelledAt: cancelled ? instantOf(cancelled, timeZone) : null,
      financialStatus: pickText("financial_status")?.toLowerCase() ?? "",
      fulfillmentStatus: pickText("fulfillment_status")?.toLowerCase() ?? "",
      currency: pickText("currency")?.toUpperCase() ?? "INR",
      subtotal,
      // The order's own discount line when the export has one; otherwise whatever the line items add up to.
      discountTotal: pickMoney("discount_amount") ?? itemDiscounts,
      shippingTotal,
      taxTotal: pickMoney("taxes") ?? 0,
      total: pickMoney("total") ?? round2(subtotal + shippingTotal),
      refundedTotal: pickMoney("refunded_amount") ?? 0,
      sourceChannel: pickText("source"),
      paymentMethod,
      paymentType: classifyPayment(paymentMethod),
      shippingCity: pickText("shipping_city"),
      shippingState: pickText("shipping_state"),
      shippingPincode: pickText("shipping_pincode"),
      discountCodes: pickText("discount_code"),
      items,
    });
  }
  return { drafts, problems };
}

// ── Loading ────────────────────────────────────────────────────────────────────────────────────

function orderData(draft: OrderDraft, customerId: string | null) {
  return {
    orderNumber: draft.orderNumber,
    customerId,
    orderDate: draft.orderDate,
    financialStatus: draft.financialStatus,
    fulfillmentStatus: draft.fulfillmentStatus,
    currency: draft.currency,
    subtotal: draft.subtotal,
    discountTotal: draft.discountTotal,
    shippingTotal: draft.shippingTotal,
    taxTotal: draft.taxTotal,
    total: draft.total,
    sourceChannel: draft.sourceChannel,
    cancelledAt: draft.cancelledAt,
    paymentMethod: draft.paymentMethod,
    paymentType: draft.paymentType,
    shippingCity: draft.shippingCity,
    shippingState: draft.shippingState,
    shippingPincode: draft.shippingPincode,
    discountCodes: draft.discountCodes,
    refundedTotal: draft.refundedTotal,
  };
}

const itemRows = (draft: OrderDraft, orderId: string) =>
  draft.items.map((item) => ({
    orderId,
    sku: item.sku,
    title: item.title,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discountAmount: item.discountAmount,
    total: item.total,
  }));

export async function loadOrders(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { drafts, problems } = buildOrderDrafts(rows, ctx.timeZone);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  // Customers: find the ones we know, create the rest, and keep each one's first order date right.
  const earliest = new Map<string, OrderDraft[]>();
  for (const draft of drafts) {
    if (draft.customerKey) earliest.set(draft.customerKey, [...(earliest.get(draft.customerKey) ?? []), draft]);
  }
  const customerKeys = [...earliest.keys()];
  const known = new Map(
    (await tx.customer.findMany({ where: { businessId, shopifyCustomerId: { in: customerKeys } } })).map((customer) => [customer.shopifyCustomerId, customer]),
  );

  const toCreate = customerKeys
    .filter((key) => !known.has(key))
    .map((key) => {
      const theirs = earliest.get(key)!.sort((a, b) => a.orderDate.getTime() - b.orderDate.getTime());
      const first = theirs[0];
      return {
        businessId,
        shopifyCustomerId: key,
        email: first.email,
        name: theirs.find((draft) => draft.customerName)?.customerName ?? null,
        phone: theirs.find((draft) => draft.phone)?.phone ?? null,
        firstOrderAt: first.orderDate,
      };
    });
  const customerIds = new Map<string, string>([...known].map(([key, customer]) => [key, customer.id]));
  if (toCreate.length > 0) {
    const created = await tx.customer.createManyAndReturn({ data: toCreate, select: { id: true, shopifyCustomerId: true }, skipDuplicates: true });
    await ledger.created("customer", created.map((customer) => customer.id));
    for (const customer of created) customerIds.set(customer.shopifyCustomerId, customer.id);
    // Someone else may have created a few of them a moment ago; those weren't returned, so look them up.
    const missing = toCreate.map((customer) => customer.shopifyCustomerId).filter((key) => !customerIds.has(key));
    if (missing.length > 0) {
      for (const customer of await tx.customer.findMany({ where: { businessId, shopifyCustomerId: { in: missing } }, select: { id: true, shopifyCustomerId: true } })) {
        customerIds.set(customer.shopifyCustomerId, customer.id);
      }
    }
  }
  for (const [key, customer] of known) {
    const theirs = earliest.get(key)!;
    const first = theirs.reduce((min, draft) => (draft.orderDate < min ? draft.orderDate : min), theirs[0].orderDate);
    const data: Prisma.CustomerUpdateInput = {};
    if (!customer.firstOrderAt || first < customer.firstOrderAt) data.firstOrderAt = first;
    if (!customer.name) data.name = theirs.find((draft) => draft.customerName)?.customerName ?? undefined;
    if (!customer.phone) data.phone = theirs.find((draft) => draft.phone)?.phone ?? undefined;
    if (Object.values(data).some((value) => value !== undefined)) await tx.customer.update({ where: { id: customer.id }, data });
  }

  // Orders: new ones are inserted together, existing ones are updated (with a before-image) or left alone.
  const existing = new Map(
    (await tx.order.findMany({ where: { businessId, shopifyOrderId: { in: drafts.map((draft) => draft.key) } }, include: { items: true } })).map((order) => [
      order.shopifyOrderId,
      order,
    ]),
  );

  const fresh = drafts.filter((draft) => !existing.has(draft.key));
  if (fresh.length > 0) {
    const created = await tx.order.createManyAndReturn({
      data: fresh.map((draft) => ({
        businessId,
        shopifyOrderId: draft.key,
        createdByImportId: importId,
        ...orderData(draft, draft.customerKey ? (customerIds.get(draft.customerKey) ?? null) : null),
      })),
      select: { id: true, shopifyOrderId: true },
    });
    const idOf = new Map(created.map((order) => [order.shopifyOrderId, order.id]));
    await tx.orderItem.createMany({ data: fresh.flatMap((draft) => itemRows(draft, idOf.get(draft.key)!)) });
    await ledger.created("order", created.map((order) => order.id));
    result.created += created.length;
  }

  const changing = drafts.filter((draft) => existing.has(draft.key));
  if (strategy === "skip_existing") {
    result.skipped += changing.length;
    return result;
  }
  if (changing.length > 0) {
    await ledger.updated("order", changing.map((draft) => ({ id: existing.get(draft.key)!.id, before: snapshot(existing.get(draft.key)) })));
    for (const draft of changing) {
      const order = existing.get(draft.key)!;
      await tx.order.update({
        where: { id: order.id },
        data: { updatedByImportId: importId, ...orderData(draft, draft.customerKey ? (customerIds.get(draft.customerKey) ?? null) : order.customerId) },
      });
    }
    // Replace the line items of all of them at once rather than one order at a time.
    await tx.orderItem.deleteMany({ where: { orderId: { in: changing.map((draft) => existing.get(draft.key)!.id) } } });
    await tx.orderItem.createMany({ data: changing.flatMap((draft) => itemRows(draft, existing.get(draft.key)!.id)) });
    result.updated += changing.length;
  }
  return result;
}

// ── Undoing ────────────────────────────────────────────────────────────────────────────────────

type OrderBefore = { items?: Record<string, unknown>[] } & Record<string, unknown>;

/** Puts back what the import changed, removes what it created, and tidies the customers it touched. */
export async function rollbackOrders({ tx, importId }: { tx: Prisma.TransactionClient; businessId: string; importId: string }): Promise<void> {
  const touched = new Set<string>();

  const orderEffects = await effectsOf(tx, importId, "order");
  for (const group of chunk(orderEffects.filter((entry) => entry.action === "updated"))) {
    const current = new Map(
      (await tx.order.findMany({ where: { id: { in: group.map((effect) => effect.entityId) } }, select: { id: true, customerId: true } })).map((order) => [order.id, order]),
    );
    const restoredItems: Prisma.OrderItemCreateManyInput[] = [];
    const restoredIds: string[] = [];
    for (const effect of group) {
      const before = effect.before as OrderBefore | null;
      const order = current.get(effect.entityId);
      if (!before || !order) continue; // removed since, or never had a before-image: nothing to put back

      const { items = [], ...scalars } = before;
      delete scalars.id;
      await tx.order.update({ where: { id: effect.entityId }, data: scalars as Prisma.OrderUncheckedUpdateInput });
      restoredIds.push(effect.entityId);
      restoredItems.push(...(items as Prisma.OrderItemCreateManyInput[]));
      if (order.customerId) touched.add(order.customerId);
      if (typeof scalars.customerId === "string") touched.add(scalars.customerId);
    }
    await tx.orderItem.deleteMany({ where: { orderId: { in: restoredIds } } });
    if (restoredItems.length > 0) await tx.orderItem.createMany({ data: restoredItems });
  }

  const createdOrders = orderEffects.filter((entry) => entry.action === "created").map((entry) => entry.entityId);
  for (const ids of chunk(createdOrders)) {
    for (const order of await tx.order.findMany({ where: { id: { in: ids } }, select: { customerId: true } })) {
      if (order.customerId) touched.add(order.customerId);
    }
    await tx.order.deleteMany({ where: { id: { in: ids } } }); // line items and refunds go with them
  }

  const createdCustomers = (await effectsOf(tx, importId, "customer")).filter((entry) => entry.action === "created").map((entry) => entry.entityId);
  for (const ids of chunk(createdCustomers)) {
    // Keep a customer that later imports' orders still point at.
    await tx.customer.deleteMany({ where: { id: { in: ids }, orders: { none: {} } } });
  }

  // First-order dates are derived from the orders, so they have to follow the orders back.
  for (const ids of chunk([...touched])) {
    await tx.$executeRaw`
      UPDATE customers SET first_order_at = (SELECT MIN(order_date) FROM orders WHERE orders.customer_id = customers.id)
      WHERE id = ANY(${ids}::text[])`;
  }
  await clearEffects(tx, importId);
}

export const SHOPIFY_ORDERS: ImportDefinition = {
  source: "shopify",
  reportType: "orders",
  label: "Orders",
  fields: ORDER_FIELDS,
  dateField: "created_at",
  groupKey: ["order_name"],
  normalize: loadOrders,
  rollback: rollbackOrders,
};
