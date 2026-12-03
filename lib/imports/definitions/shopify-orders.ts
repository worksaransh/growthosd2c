// Shopify's "Export orders" CSV. One row per line item: the order's own columns (date, totals, status, address) are
// filled on the order's first row and left blank on the rest, so rows are grouped by order before anything is read
// from them. The column names below are Shopify's own; the mapping step is the safety net for an export that differs.
import { Prisma } from "@/generated/prisma/client";
import { linkParcelsToOrders } from "@/lib/orders/link";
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
  { key: "payment_ref", label: "Payment reference", type: "string", aliases: ["payment reference", "payment id", "payment references", "payment gateway reference"] },
  { key: "tracking_numbers", label: "Tracking numbers", type: "string", aliases: ["tracking numbers", "tracking number", "fulfillment tracking numbers", "awb numbers"] },
  { key: "refunded_amount", label: "Refunded amount", type: "currency", aliases: ["refunded amount", "total refunded", "refund amount"] },
  { key: "cancelled_at", label: "Cancelled at", type: "datetime", aliases: ["cancelled at", "canceled at", "cancel date"] },
  { key: "tags", label: "Order tags", type: "string", aliases: ["tags", "order tags"] },
  { key: "note_attributes", label: "Note attributes", type: "string", aliases: ["note attributes", "additional details", "cart attributes"] },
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

/**
 * How an order was paid, when Shopify's own "Payment Method" column is empty. A checkout app such as GoKwik places cash-on-delivery orders with no payment
 * gateway at all (there is no payment yet), and says what happened in the order's note attributes ("Payment_Method: Cash on Delivery") and tags ("COD",
 * "GoKwik"). Half of this business's orders are like that; read as "payment not known" they made the COD share and every COD figure wrong.
 * The note attribute is used first (it is the checkout's own statement), then a COD tag. Nothing is guessed when neither is there.
 */
export function paymentFromCheckout(tags: string | null, noteAttributes: string | null): string | null {
  const stated = /(?:^|[\n\r,;])\s*Payment[_ ]Method\s*[:=]\s*([^\n\r,;]+)/i.exec(noteAttributes ?? "")?.[1]?.trim();
  const tagList = (tags ?? "").split(",").map((tag) => tag.trim().toLowerCase());
  const viaGokwik = tagList.includes("gokwik") || /gokwik/i.test(noteAttributes ?? "");
  const method = stated && stated !== "" ? stated : tagList.includes("cod") ? "Cash on Delivery" : null;
  if (!method) return null;
  return viaGokwik && !/gokwik/i.test(method) ? `Gokwik ${method}` : method;
}

/** Shopify prefixes values that look like numbers (zip codes, phone numbers) with an apostrophe so Excel keeps them as text. */
export function cleanText(value: string | null): string | null {
  const text = value?.replace(/^'+/, "").trim() ?? "";
  return text === "" ? null : text;
}

// Words people type where an email is required, so the order goes through. Many different people write them, and none of them is one person.
const PLACEHOLDER_LOCAL = new Set(["no", "none", "na", "nil", "null", "noemail", "no-email", "no.email", "nomail", "dummy"]);

/** An email address that could belong to one person, lower-cased; null for blanks, placeholders ("n/a", "-", "noemail@x.com") and text that isn't an address. */
export function usableEmail(value: string | null): string | null {
  const mail = value?.trim().toLowerCase().replace(/^<|>$/g, "") ?? "";
  if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(mail)) return null;
  return PLACEHOLDER_LOCAL.has(mail.slice(0, mail.lastIndexOf("@"))) ? null : mail;
}

// Excel turns 9876543210 into 9.87654E+09 when a CSV is opened and saved; what is left is not the phone number.
const MANGLED_NUMBER = /^[\d.,\s+-]*\d[\d.,]*e[+-]?\d+$/i;
const PLACEHOLDER_PHONES = new Set(["1234567890", "0123456789", "9876543210", "1234512345", "1111122222"]);

/**
 * The last ten digits of a phone number written any way ("+91 98123 45678", "098123-45678", "9812345678"), or null when it can't identify one person: fewer
 * than ten digits, a number Excel has shortened, or a number people make up ("9999999999", "1234567890").
 */
export function usablePhone(value: string | null): string | null {
  const raw = value?.trim() ?? "";
  if (raw === "" || MANGLED_NUMBER.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10) return null;
  const ten = digits.slice(-10);
  return /^(\d)\1{9}$/.test(ten) || PLACEHOLDER_PHONES.has(ten) ? null : ten;
}

/** Who the buyer is, as a stable key: the email, else the phone number. Orders with neither (or only a placeholder) stay anonymous: never lumped with other people's. */
export function customerKeyOf(email: string | null, phone: string | null): string | null {
  const mail = usableEmail(email);
  if (mail) return `email:${mail}`;
  const ten = usablePhone(phone);
  return ten ? `phone:${ten}` : null;
}

/**
 * Orders with no email but a phone number are keyed by the phone, which would make a person who gave their email on one order and not on the next two
 * customers. When exactly ONE customer holds that phone number (in the database, or in this file with an email) and it is an email customer, the order
 * is put with it. When two or more customers share the number (a family, an office), or it already has a customer of its own, nothing is guessed and
 * the order keeps its own phone key, so two people are never merged on a guess.
 */
export async function linkPhoneOnlyOrders(tx: Prisma.TransactionClient, businessId: string, drafts: OrderDraft[]): Promise<number> {
  const phoneOnly = drafts.filter((draft) => draft.customerKey?.startsWith("phone:"));
  if (phoneOnly.length === 0) return 0;
  const phones = [...new Set(phoneOnly.map((draft) => draft.customerKey!.slice(6)))];

  const owners = new Map<string, Set<string>>();
  const own = (ten: string, key: string) => owners.set(ten, (owners.get(ten) ?? new Set()).add(key));
  for (const draft of drafts) {
    const ten = usablePhone(draft.phone);
    if (draft.customerKey?.startsWith("email:") && ten) own(ten, draft.customerKey);
  }
  for (const group of chunk(phones, 2000)) {
    const stored = await tx.$queryRaw<{ key: string; ten: string }[]>(Prisma.sql`
      SELECT shopify_customer_id AS key, right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) AS ten
      FROM customers
      WHERE business_id = ${businessId} AND phone IS NOT NULL AND right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) IN (${Prisma.join(group)})
      UNION
      SELECT shopify_customer_id AS key, substring(shopify_customer_id from 7) AS ten
      FROM customers WHERE business_id = ${businessId} AND shopify_customer_id IN (${Prisma.join(group.map((ten) => `phone:${ten}`))})`);
    for (const row of stored) own(row.ten, row.key);
  }

  let linked = 0;
  for (const draft of phoneOnly) {
    const held = owners.get(draft.customerKey!.slice(6));
    if (held?.size !== 1) continue;
    const [only] = held;
    if (only.startsWith("email:")) {
      draft.customerKey = only;
      linked += 1;
    }
  }
  return linked;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type OrderItemDraft = { sku: string | null; title: string | null; quantity: number; unitPrice: number; discountAmount: number; total: number };

export type OrderDraft = {
  /** What identifies the order in Shopify: its numeric id when the export has one, else its number. */
  key: string;
  /** The key is the order's own id, not its number (an id outlives a change to the order-number prefix). */
  idKnown: boolean;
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
  /** What Shopify prints as the payment's reference: how the gateway's own report is tied back to this order. */
  paymentReference: string | null;
  /** The AWBs of the order's fulfilments, space separated, when the source says (the API does; an export does not). */
  trackingNumbers: string | null;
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
/** An id that Excel has turned into scientific notation ("5.1E+12") has lost its digits and would merge many orders into one. */
const MANGLED_ID = /^[\d.,]+e[+-]?\d+$/i;

/** Line items from rows that had no order-level columns, so they can only be added to an order loaded from other rows. */
export type LooseRows = { orderNumber: string; items: OrderItemDraft[]; problem: LoadProblem };

export function buildOrderDrafts(rows: NormalizeRow[], timeZone: string): { drafts: OrderDraft[]; problems: LoadProblem[]; loose: LooseRows[] } {
  // Rows belong together by the order NUMBER, which every row carries; the id may be filled on only some of an order's rows.
  const groups = new Map<string, NormalizeRow[]>();
  for (const row of rows) {
    const name = cleanText(text(row.record, "order_name")) ?? cleanText(text(row.record, "order_id"));
    if (!name) continue;
    const group = groups.get(name);
    if (group) group.push(row);
    else groups.set(name, [row]);
  }

  const drafts: OrderDraft[] = [];
  const problems: LoadProblem[] = [];
  const loose: LooseRows[] = [];
  const usedKeys = new Set<string>();

  for (const [name, group] of groups) {
    const firstRow = group[0].rowNumber;
    const idText = group.map(({ record }) => cleanText(text(record, "order_id"))).find((value) => value !== null) ?? null;
    // The order's own id when the file has a usable one that no other order in it has, else its number.
    const idKnown = idText !== null && !MANGLED_ID.test(idText) && !usedKeys.has(idText);
    const key = idKnown ? idText : name;
    usedKeys.add(key);
    const pick = <T>(read: (record: MappedRecord) => T | null): T | null => {
      for (const { record } of group) {
        const value = read(record);
        if (value !== null) return value;
      }
      return null;
    };
    const pickText = (field: string) => pick((record) => cleanText(text(record, field)));
    const pickMoney = (field: string) => pick((record) => money(record, field));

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

    const created = pick((record) => moment(record, "created_at"));
    if (!created) {
      const problem = { row: firstRow, message: `Order ${key} has no order date on any of its rows, so it was left out.` };
      problems.push(problem);
      // Rows that carry no order-level columns at all may be the rest of an order whose first rows were loaded in an earlier
      // chunk (the file wasn't in order); the loader decides, and takes the problem back if so.
      if (items.length > 0) loose.push({ orderNumber: name, items, problem });
      continue;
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
    // Shopify's own payment method when it has one; otherwise what the checkout app wrote on the order (GoKwik's cash-on-delivery orders have no gateway).
    const paymentMethod = pickText("payment_method") ?? paymentFromCheckout(pickText("tags"), pick((record) => text(record, "note_attributes")));
    const cancelled = pick((record) => moment(record, "cancelled_at"));

    drafts.push({
      key,
      idKnown,
      orderNumber: pickText("order_name") ?? name,
      firstRow,
      customerKey: customerKeyOf(email, phone),
      email: usableEmail(email),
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
      paymentReference: pickText("payment_ref"),
      trackingNumbers: pickText("tracking_numbers"),
      paymentType: classifyPayment(paymentMethod),
      shippingCity: pickText("shipping_city"),
      shippingState: pickText("shipping_state"),
      shippingPincode: pickText("shipping_pincode"),
      discountCodes: pickText("discount_code"),
      items,
    });
  }
  return { drafts, problems, loose };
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
    paymentReference: draft.paymentReference,
    // Only when the source gave some: a file without the column must not wipe what an earlier read stored.
    ...(draft.trackingNumbers ? { trackingNumbers: draft.trackingNumbers } : {}),
    paymentType: draft.paymentType,
    shippingCity: draft.shippingCity,
    shippingState: draft.shippingState,
    shippingPincode: draft.shippingPincode,
    discountCodes: draft.discountCodes,
    refundedTotal: draft.refundedTotal,
  };
}

const itemRowsOf = (items: OrderItemDraft[], orderId: string) =>
  items.map((item) => ({
    orderId,
    sku: item.sku,
    title: item.title,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    discountAmount: item.discountAmount,
    total: item.total,
  }));
const itemRows = (draft: OrderDraft, orderId: string) => itemRowsOf(draft.items, orderId);

type StoredOrder = Prisma.OrderGetPayload<{ include: { items: true } }>;

/**
 * Rows with no order-level columns (they were far from the order's first rows, in another chunk) add their lines to the order
 * this import already loaded; or, for an order that existed before and is being skipped, are skipped with it. Either way the
 * "no order date" problem raised for them is taken back, because they were never a separate order.
 */
async function attachLooseRows(ctx: NormalizeContext, loose: LooseRows[], problems: LoadProblem[]): Promise<void> {
  if (loose.length === 0) return;
  const { tx, businessId, importId, strategy } = ctx;
  const found = await tx.order.findMany({
    where: { businessId, orderNumber: { in: [...new Set(loose.map((rows) => rows.orderNumber))] } },
    select: { id: true, orderNumber: true, createdByImportId: true, updatedByImportId: true },
  });
  const mine = new Map(found.filter((order) => order.createdByImportId === importId || order.updatedByImportId === importId).map((order) => [order.orderNumber, order.id]));
  const earlier = new Set(found.map((order) => order.orderNumber));

  const lines: ReturnType<typeof itemRowsOf> = [];
  for (const rows of loose) {
    const orderId = mine.get(rows.orderNumber);
    const takenBack = orderId !== undefined || (strategy === "skip_existing" && earlier.has(rows.orderNumber));
    if (!takenBack) continue;
    if (orderId !== undefined) lines.push(...itemRowsOf(rows.items, orderId));
    const at = problems.indexOf(rows.problem);
    if (at >= 0) problems.splice(at, 1);
  }
  if (lines.length > 0) await tx.orderItem.createMany({ data: lines });
}

export async function loadOrders(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { drafts, problems, loose } = buildOrderDrafts(rows, ctx.timeZone);
  await attachLooseRows(ctx, loose, problems);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  await linkPhoneOnlyOrders(tx, businessId, drafts);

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
  const existing = new Map<string, StoredOrder>(
    (await tx.order.findMany({ where: { businessId, shopifyOrderId: { in: drafts.map((draft) => draft.key) } }, include: { items: true } })).map((order) => [
      order.shopifyOrderId,
      order,
    ]),
  );

  // One export names an order by its id and another, without that column, by its number. Match those up by number rather
  // than store the same order twice (which would double its revenue).
  const unmatched = drafts.filter((draft) => !existing.has(draft.key));
  if (unmatched.length > 0) {
    const claimed = new Set([...existing.values()].map((order) => order.id));
    const byNumber = new Map<string, StoredOrder[]>();
    const numbers = [...new Set(unmatched.map((draft) => draft.orderNumber))];
    for (const order of await tx.order.findMany({ where: { businessId, orderNumber: { in: numbers } }, include: { items: true } })) {
      byNumber.set(order.orderNumber, [...(byNumber.get(order.orderNumber) ?? []), order]);
    }
    for (const draft of unmatched) {
      const same = byNumber.get(draft.orderNumber);
      // Only when it is unambiguous: one stored order has that number and no other draft has already taken it.
      if (same?.length === 1 && !claimed.has(same[0].id)) {
        existing.set(draft.key, same[0]);
        claimed.add(same[0].id);
      }
    }
  }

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

  const matched = drafts.filter((draft) => existing.has(draft.key));

  // An order this very import already wrote (its rows weren't next to each other in the file, so they landed in two chunks)
  // gets the rest of its line items added; replacing the items would drop the ones the first chunk wrote.
  const continuing = matched.filter((draft) => {
    const order = existing.get(draft.key)!;
    return order.createdByImportId === importId || order.updatedByImportId === importId;
  });
  if (continuing.length > 0) {
    await tx.orderItem.createMany({ data: continuing.flatMap((draft) => itemRows(draft, existing.get(draft.key)!.id)) });
  }
  const changing = matched.filter((draft) => !continuing.includes(draft));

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
        data: {
          updatedByImportId: importId,
          ...orderData(draft, draft.customerKey ? (customerIds.get(draft.customerKey) ?? null) : order.customerId),
          // An id outlives a change to the order-number prefix, so an order first stored by its number takes the id when a later file has it.
          ...(draft.idKnown && order.shopifyOrderId !== draft.key ? { shopifyOrderId: draft.key } : {}),
        },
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
  // The same item can be on two lines of one order (a gift set bought twice, a personalization charge per item): both are real lines.
  repeatsAreLines: true,
  // Orders that carry tracking numbers complete the link to parcels already loaded.
  normalize: async (ctx, rows) => {
    const result = await loadOrders(ctx, rows);
    await linkParcelsToOrders(ctx.tx, ctx.businessId);
    return result;
  },
  rollback: rollbackOrders,
};
