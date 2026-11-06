// Sample Shopify orders: a made-up shop's orders over a few months, written as a standard "Export orders" CSV, with the
// totals worked out independently of the importer so the importer and the dashboards can be checked against them.
// Everything is invented. The files are named SAMPLE-... so the app can tell sample data from real data.
import { FIRST_NAMES, LAST_NAMES, SAMPLE_CITIES, SAMPLE_PRODUCTS, type SampleCity, type SampleProduct } from "./catalog";
import { toCsv } from "./csv";
import { makeRng } from "./rng";
import { addDays, fixed2, istDay, istInstant, money, shopifyStamp, weekday } from "./time";

export type SampleConfig = {
  seed: number;
  /** The last day covered, as an ISO date. Fixed by default so the data doesn't move from run to run. */
  endDate: string;
  days: number;
  ordersPerDay: number;
};

export const DEFAULT_SAMPLE: SampleConfig = { seed: 20261105, endDate: "2026-10-31", days: 90, ordersPerDay: 14 };

export type SampleCustomer = { key: string; email: string; name: string; phone: string | null; city: SampleCity };

export type SampleLine = { product: SampleProduct; quantity: number; unitPrice: number; discount: number };

export type SampleOrder = {
  number: number;
  id: string;
  createdAt: Date;
  customer: SampleCustomer;
  lines: SampleLine[];
  discountCode: string | null;
  discount: number;
  /** After discount, before shipping, as Shopify's "Subtotal" column. */
  subtotal: number;
  shipping: number;
  taxes: number;
  total: number;
  paymentMethod: string;
  paymentType: "cod" | "prepaid";
  financialStatus: "paid" | "pending" | "refunded" | "partially_refunded" | "voided";
  fulfillmentStatus: "fulfilled" | "unfulfilled";
  cancelledAt: Date | null;
  refunded: number;
  source: string;
};

const DISCOUNTS = [
  { code: "WELCOME10", kind: "percent" as const, value: 10 },
  { code: "FESTIVE15", kind: "percent" as const, value: 15 },
  { code: "FLAT50", kind: "flat" as const, value: 50 },
];

export function generateOrders(config: SampleConfig = DEFAULT_SAMPLE): { orders: SampleOrder[]; customers: SampleCustomer[] } {
  const rng = makeRng(config.seed);
  const customers: SampleCustomer[] = [];
  const orders: SampleOrder[] = [];
  const startDay = addDays(config.endDate, -(config.days - 1));
  let number = 1000;

  const newCustomer = (): SampleCustomer => {
    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    const serial = customers.length + 1;
    const email = `${first}.${last}.${serial}@example.com`.toLowerCase();
    return {
      key: `email:${email}`,
      email,
      name: `${first} ${last}`,
      phone: rng.chance(0.35) ? `+91 00000 ${String(10000 + serial).slice(-5)}` : null,
      city: rng.weighted(SAMPLE_CITIES),
    };
  };

  for (let d = 0; d < config.days; d++) {
    const day = addDays(startDay, d);
    const growth = 1 + (0.4 * d) / config.days;
    const weekend = [0, 6].includes(weekday(day)) ? 1.15 : weekday(day) === 1 ? 1.05 : 1;
    const campaign = d % 17 === 9 ? 1.6 : 1; // a sale day now and then
    const count = Math.max(1, Math.round(config.ordersPerDay * growth * weekend * campaign * (0.85 + 0.3 * rng.next())));

    const todays: SampleOrder[] = [];
    for (let n = 0; n < count; n++) {
      const returning = customers.length > 20 && rng.chance(0.3);
      const customer = returning ? customers[rng.int(0, customers.length - 1)] : newCustomer();
      if (!returning) customers.push(customer);

      const lineCount = rng.weighted([{ item: 1, weight: 55 }, { item: 2, weight: 30 }, { item: 3, weight: 15 }]);
      const chosen = new Set<SampleProduct>();
      while (chosen.size < lineCount) chosen.add(rng.pick(SAMPLE_PRODUCTS));
      const lines: SampleLine[] = [...chosen].map((product) => ({
        product,
        quantity: rng.weighted([{ item: 1, weight: 70 }, { item: 2, weight: 22 }, { item: 3, weight: 8 }]),
        unitPrice: product.price,
        discount: 0,
      }));
      const gross = money(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));

      let discountCode: string | null = null;
      let discount = 0;
      if (rng.chance(0.28)) {
        const offer = rng.pick(DISCOUNTS);
        discountCode = offer.code;
        discount = Math.min(gross, offer.kind === "percent" ? money((gross * offer.value) / 100) : offer.value);
        // Shopify spreads an order's discount over its lines in proportion to their value.
        let left = discount;
        lines.forEach((line, index) => {
          const share = index === lines.length - 1 ? left : money((discount * line.unitPrice * line.quantity) / gross);
          line.discount = share;
          left = money(left - share);
        });
      }

      const subtotal = money(gross - discount);
      const paymentType = rng.chance(0.52) ? "cod" : "prepaid";
      const shipping = paymentType === "cod" ? (subtotal >= 499 ? 40 : 70) : subtotal >= 499 ? 0 : 50;
      const taxes = money(((subtotal + shipping) * 18) / 118); // prices include 18% GST
      const total = money(subtotal + shipping);

      const hour = rng.weighted([
        { item: 9, weight: 6 }, { item: 11, weight: 9 }, { item: 13, weight: 8 }, { item: 15, weight: 8 },
        { item: 18, weight: 12 }, { item: 20, weight: 14 }, { item: 22, weight: 9 }, { item: 2, weight: 2 },
      ]);
      const createdAt = istInstant(day, hour, rng.int(0, 59), rng.int(0, 59));

      const cancelled = rng.chance(0.035);
      const refundedKind = !cancelled && rng.chance(0.03) ? (rng.chance(0.4) ? "full" : "partial") : null;
      const old = d < config.days - 4;

      let financialStatus: SampleOrder["financialStatus"] = paymentType === "prepaid" ? "paid" : old && rng.chance(0.88) ? "paid" : "pending";
      let refunded = 0;
      if (cancelled) {
        financialStatus = paymentType === "prepaid" ? "refunded" : "voided";
        refunded = paymentType === "prepaid" ? total : 0;
      } else if (refundedKind === "full") {
        financialStatus = "refunded";
        refunded = total;
      } else if (refundedKind === "partial") {
        financialStatus = "partially_refunded";
        refunded = money(total * (0.3 + 0.3 * rng.next()));
      }

      todays.push({
        number: 0,
        id: "",
        createdAt,
        customer,
        lines,
        discountCode,
        discount,
        subtotal,
        shipping,
        taxes,
        total,
        paymentMethod: paymentType === "cod" ? "Cash on Delivery (COD)" : "PayU",
        paymentType,
        financialStatus,
        fulfillmentStatus: !cancelled && old && rng.chance(0.96) ? "fulfilled" : "unfulfilled",
        cancelledAt: cancelled ? new Date(createdAt.getTime() + rng.int(1, 48) * 3_600_000) : null,
        refunded,
        source: rng.chance(0.9) ? "web" : "shopify_draft_order",
      });
    }

    todays.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (const order of todays) {
      order.number = ++number;
      order.id = String(5_100_000_000_000 + order.number);
      orders.push(order);
    }
  }
  return { orders, customers };
}

// ── The CSV ────────────────────────────────────────────────────────────────────────────────────

/** The columns of Shopify's "Export orders" CSV, in its order. */
export const SHOPIFY_EXPORT_HEADERS = [
  "Name", "Email", "Financial Status", "Paid at", "Fulfillment Status", "Fulfilled at", "Accepts Marketing", "Currency", "Subtotal", "Shipping", "Taxes",
  "Total", "Discount Code", "Discount Amount", "Shipping Method", "Created at", "Lineitem quantity", "Lineitem name", "Lineitem price",
  "Lineitem compare at price", "Lineitem sku", "Lineitem requires shipping", "Lineitem taxable", "Lineitem fulfillment status", "Billing Name", "Billing Street",
  "Billing Address1", "Billing Address2", "Billing Company", "Billing City", "Billing Zip", "Billing Province", "Billing Country", "Billing Phone", "Shipping Name",
  "Shipping Street", "Shipping Address1", "Shipping Address2", "Shipping Company", "Shipping City", "Shipping Zip", "Shipping Province", "Shipping Country",
  "Shipping Phone", "Notes", "Note Attributes", "Cancelled at", "Payment Method", "Payment Reference", "Refunded Amount", "Vendor", "Outstanding Balance",
  "Employee", "Location", "Device ID", "Id", "Tags", "Risk Level", "Source", "Lineitem discount", "Tax 1 Name", "Tax 1 Value", "Phone", "Receipt Number",
  "Duties", "Billing Province Name", "Shipping Province Name", "Payment ID", "Payment Terms Name", "Next Payment Due At", "Payment References",
] as const;

const PROVINCE_CODES: Record<string, string> = {
  Maharashtra: "MH", Delhi: "DL", Karnataka: "KA", Telangana: "TS", "Tamil Nadu": "TN", "West Bengal": "WB", Gujarat: "GJ",
  Rajasthan: "RJ", "Uttar Pradesh": "UP", Bihar: "BR", Assam: "AS",
};

export function shopifyCsv(orders: readonly SampleOrder[]): string {
  const index = new Map(SHOPIFY_EXPORT_HEADERS.map((header, position) => [header as string, position]));
  const rows: string[][] = [];
  const blank = () => SHOPIFY_EXPORT_HEADERS.map(() => "");

  for (const order of orders) {
    order.lines.forEach((line, position) => {
      const row = blank();
      const set = (header: string, value: string | number) => {
        row[index.get(header)!] = String(value);
      };
      set("Name", `#${order.number}`);
      set("Lineitem quantity", line.quantity);
      set("Lineitem name", line.product.title);
      set("Lineitem price", fixed2(line.unitPrice));
      set("Lineitem sku", line.product.sku);
      set("Lineitem requires shipping", "true");
      set("Lineitem taxable", "true");
      set("Lineitem fulfillment status", order.fulfillmentStatus === "fulfilled" ? "fulfilled" : "pending");
      set("Lineitem discount", fixed2(line.discount));
      set("Vendor", line.product.vendor);

      if (position === 0) {
        const { city } = order.customer;
        set("Email", order.customer.email);
        set("Financial Status", order.financialStatus);
        if (order.financialStatus === "paid" || order.financialStatus.endsWith("refunded")) set("Paid at", shopifyStamp(order.createdAt));
        set("Fulfillment Status", order.fulfillmentStatus);
        if (order.fulfillmentStatus === "fulfilled") set("Fulfilled at", shopifyStamp(new Date(order.createdAt.getTime() + 86_400_000)));
        set("Accepts Marketing", "no");
        set("Currency", "INR");
        set("Subtotal", fixed2(order.subtotal));
        set("Shipping", fixed2(order.shipping));
        set("Taxes", fixed2(order.taxes));
        set("Total", fixed2(order.total));
        if (order.discountCode) set("Discount Code", order.discountCode);
        set("Discount Amount", fixed2(order.discount));
        set("Shipping Method", order.shipping === 0 ? "Free Shipping" : "Standard");
        set("Created at", shopifyStamp(order.createdAt));
        set("Billing Name", order.customer.name);
        set("Billing City", city.city);
        set("Billing Zip", `'${city.pincode}`);
        set("Billing Province", PROVINCE_CODES[city.state] ?? "");
        set("Billing Country", "IN");
        set("Shipping Name", order.customer.name);
        set("Shipping City", city.city);
        set("Shipping Zip", `'${city.pincode}`);
        set("Shipping Province", PROVINCE_CODES[city.state] ?? "");
        set("Shipping Country", "IN");
        if (order.customer.phone) {
          set("Shipping Phone", `'${order.customer.phone}`);
          set("Phone", `'${order.customer.phone}`);
        }
        if (order.cancelledAt) set("Cancelled at", shopifyStamp(order.cancelledAt));
        set("Payment Method", order.paymentMethod);
        set("Payment Reference", `${order.paymentType === "cod" ? "COD" : "PAYU"}-${order.number}`);
        set("Refunded Amount", fixed2(order.refunded));
        set("Id", order.id);
        set("Source", order.source);
        set("Billing Province Name", city.state);
        set("Shipping Province Name", city.state);
      } else {
        set("Id", order.id);
      }
      rows.push(row);
    });
  }
  return toCsv(SHOPIFY_EXPORT_HEADERS, rows);
}

// ── What the numbers should be ─────────────────────────────────────────────────────────────────

export type SalesTruth = {
  orders: number;
  cancelledOrders: number;
  netOrders: number;
  gross: number;
  discounts: number;
  cancellations: number;
  refunds: number;
  netRevenue: number;
  units: number;
  shipping: number;
  taxes: number;
  codOrders: number;
  prepaidOrders: number;
  customers: number;
  newCustomers: number;
};

const grossOf = (order: SampleOrder) => money(order.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));

/** The sales figures for the orders placed from `from` to `to` (India days, both included), by the rules in docs/metric-definitions.md. */
export function salesTruth(orders: readonly SampleOrder[], from: string, to: string): SalesTruth {
  const inRange = orders.filter((order) => {
    const day = istDay(order.createdAt);
    return day >= from && day <= to;
  });
  const net = inRange.filter((order) => !order.cancelledAt);
  const cancelled = inRange.filter((order) => order.cancelledAt);

  const gross = money(inRange.reduce((sum, order) => sum + grossOf(order), 0));
  const discounts = money(inRange.reduce((sum, order) => sum + order.discount, 0));
  const cancellations = money(cancelled.reduce((sum, order) => sum + grossOf(order) - order.discount, 0));
  // A refund can include the shipping that was charged, which gross never held, so it is counted only up to the items' value after the discount.
  const refunds = money(net.reduce((sum, order) => sum + Math.min(order.refunded, Math.max(grossOf(order) - order.discount, 0)), 0));

  // A customer is new in the period when they had no earlier order that stood; one whose first order was cancelled isn't counted as new until one goes through.
  const firstSeen = new Map<string, string>();
  for (const order of [...orders].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    if (!order.cancelledAt && !firstSeen.has(order.customer.key)) firstSeen.set(order.customer.key, istDay(order.createdAt));
  }
  const buyers = new Set(net.map((order) => order.customer.key));

  return {
    orders: inRange.length,
    cancelledOrders: cancelled.length,
    netOrders: net.length,
    gross,
    discounts,
    cancellations,
    refunds,
    netRevenue: money(gross - discounts - cancellations - refunds),
    units: net.reduce((sum, order) => sum + order.lines.reduce((s, line) => s + line.quantity, 0), 0),
    shipping: money(net.reduce((sum, order) => sum + order.shipping, 0)),
    taxes: money(net.reduce((sum, order) => sum + order.taxes, 0)),
    codOrders: net.filter((order) => order.paymentType === "cod").length,
    prepaidOrders: net.filter((order) => order.paymentType === "prepaid").length,
    customers: buyers.size,
    newCustomers: [...buyers].filter((key) => {
      const first = firstSeen.get(key)!;
      return first >= from && first <= to;
    }).length,
  };
}
