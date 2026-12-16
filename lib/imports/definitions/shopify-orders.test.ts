import { describe, expect, it } from "vitest";
import { inferColumns } from "../infer";
import { suggestMapping } from "../mapping";
import type { MappedRecord, NormalizeRow } from "../types";
import { SHOPIFY_ORDERS, buildOrderDrafts, classifyPayment, cleanText, customerKeyOf, paymentFromCheckout, usableEmail, usablePhone } from "./shopify-orders";

// The header row of Shopify's "Export orders" CSV.
const SHOPIFY_HEADERS = [
  "Name","Email","Financial Status","Paid at","Fulfillment Status","Fulfilled at","Accepts Marketing","Currency","Subtotal","Shipping","Taxes","Total",
  "Discount Code","Discount Amount","Shipping Method","Created at","Lineitem quantity","Lineitem name","Lineitem price","Lineitem compare at price",
  "Lineitem sku","Lineitem requires shipping","Lineitem taxable","Lineitem fulfillment status","Billing Name","Billing Street","Billing Address1",
  "Billing Address2","Billing Company","Billing City","Billing Zip","Billing Province","Billing Country","Billing Phone","Shipping Name","Shipping Street",
  "Shipping Address1","Shipping Address2","Shipping Company","Shipping City","Shipping Zip","Shipping Province","Shipping Country","Shipping Phone","Notes",
  "Note Attributes","Cancelled at","Payment Method","Payment Reference","Refunded Amount","Vendor","Outstanding Balance","Employee","Location","Device ID",
  "Id","Tags","Risk Level","Source","Lineitem discount","Tax 1 Name","Tax 1 Value","Tax 2 Name","Tax 2 Value","Phone","Receipt Number","Duties",
  "Billing Province Name","Shipping Province Name","Payment ID","Payment Terms Name","Next Payment Due At","Payment References",
];

function shopifyRow(values: Record<string, string>): string[] {
  return SHOPIFY_HEADERS.map((header) => values[header] ?? "");
}

describe("column mapping for a standard Shopify orders export", () => {
  const rows = [
    shopifyRow({
      Name: "#1001", Email: "a@example.com", "Financial Status": "paid", "Paid at": "2026-09-01 14:23:45 +0530", "Fulfillment Status": "fulfilled",
      Currency: "INR", Subtotal: "1100.00", Shipping: "50.00", Taxes: "198.00", Total: "1150.00", "Discount Code": "WELCOME10", "Discount Amount": "100.00",
      "Created at": "2026-09-01 14:23:45 +0530", "Lineitem quantity": "2", "Lineitem name": "Gel Pen Blue", "Lineitem price": "550.00", "Lineitem sku": "PEN-BLU",
      "Shipping City": "Pune", "Shipping Zip": "'411001", "Shipping Province Name": "Maharashtra", "Payment Method": "Cash on Delivery (COD)", "Refunded Amount": "0.00",
      Id: "5123456789012", Source: "web", "Lineitem discount": "0.00", Phone: "'+919812345678", "Billing Name": "A Buyer", "Shipping Name": "A Buyer",
    }),
    shopifyRow({ Name: "#1001", "Lineitem quantity": "1", "Lineitem name": "Notebook A5", "Lineitem price": "100.00", "Lineitem sku": "NB-A5", "Lineitem discount": "0.00" }),
  ];
  const { map } = suggestMapping(SHOPIFY_ORDERS, inferColumns(SHOPIFY_HEADERS, rows));

  it.each([
    ["order_name", "Name"],
    ["order_id", "Id"],
    ["created_at", "Created at"],
    ["email", "Email"],
    ["phone", "Phone"],
    ["financial_status", "Financial Status"],
    ["fulfillment_status", "Fulfillment Status"],
    ["currency", "Currency"],
    ["subtotal", "Subtotal"],
    ["shipping", "Shipping"],
    ["taxes", "Taxes"],
    ["total", "Total"],
    ["discount_code", "Discount Code"],
    ["discount_amount", "Discount Amount"],
    ["payment_method", "Payment Method"],
    ["payment_ref", "Payment Reference"],
    ["refunded_amount", "Refunded Amount"],
    ["cancelled_at", "Cancelled at"],
    ["source", "Source"],
    ["shipping_city", "Shipping City"],
    ["shipping_state", "Shipping Province Name"],
    ["shipping_pincode", "Shipping Zip"],
    ["item_quantity", "Lineitem quantity"],
    ["item_name", "Lineitem name"],
    ["item_price", "Lineitem price"],
    ["item_sku", "Lineitem sku"],
    ["item_discount", "Lineitem discount"],
  ])("maps %s to the column called %s", (field, header) => {
    expect(map[field]).toBe(header);
  });
});

describe("payment, text and customer helpers", () => {
  it("tells cash on delivery from paying up front", () => {
    expect(classifyPayment("Cash on Delivery (COD)")).toBe("cod");
    expect(classifyPayment("cod")).toBe("cod");
    expect(classifyPayment("Cash")).toBe("cod");
    expect(classifyPayment("PayU Biz")).toBe("prepaid");
    expect(classifyPayment("Razorpay")).toBe("prepaid");
    expect(classifyPayment("UPI")).toBe("prepaid");
    expect(classifyPayment("")).toBe("unknown");
    expect(classifyPayment(null)).toBe("unknown");
  });

  it("strips the apostrophe Shopify puts in front of number-like text", () => {
    expect(cleanText("'411001")).toBe("411001");
    expect(cleanText("'+919812345678")).toBe("+919812345678");
    expect(cleanText("  Pune ")).toBe("Pune");
    expect(cleanText("")).toBeNull();
    expect(cleanText(null)).toBeNull();
  });

  it("identifies a buyer by email, else by the last ten digits of their phone, else not at all", () => {
    expect(customerKeyOf("A@Example.com ", null)).toBe("email:a@example.com");
    expect(customerKeyOf(null, "+91 98123 45678")).toBe("phone:9812345678");
    expect(customerKeyOf(null, "12345")).toBeNull();
    expect(customerKeyOf(null, null)).toBeNull();
  });
});

const NOW = { date: "2026-09-01", instant: new Date("2026-09-01T08:53:45Z") };
const rec = (values: MappedRecord): MappedRecord => ({
  order_name: null, order_id: null, created_at: null, email: null, phone: null, customer_name: null, financial_status: null, fulfillment_status: null,
  currency: null, subtotal: null, shipping: null, taxes: null, total: null, discount_code: null, discount_amount: null, payment_method: null,
  refunded_amount: null, cancelled_at: null, source: null, shipping_city: null, shipping_state: null, shipping_pincode: null, item_quantity: null,
  item_name: null, item_price: null, item_sku: null, item_discount: null, ...values,
});
const row = (rowNumber: number, values: MappedRecord): NormalizeRow => ({ rowNumber, record: rec(values) });

describe("buildOrderDrafts", () => {
  const first = row(2, {
    order_name: "#1001", email: "a@example.com", customer_name: "A Buyer", created_at: NOW, financial_status: "Paid", fulfillment_status: "Fulfilled",
    currency: "inr", subtotal: 1100, shipping: 50, taxes: 198, total: 1150, discount_amount: 100, payment_method: "Cash on Delivery (COD)",
    shipping_city: "Pune", shipping_state: "Maharashtra", shipping_pincode: "'411001", item_quantity: 2, item_name: "Gel Pen Blue", item_price: 550,
    item_sku: "PEN-BLU", item_discount: 0,
  });
  const second = row(3, { order_name: "#1001", item_quantity: 1, item_name: "Notebook A5", item_price: 100, item_sku: "NB-A5", item_discount: 0 });

  it("builds one order from its line-item rows, reading order-level columns from the first row", () => {
    const { drafts, problems } = buildOrderDrafts([first, second], "Asia/Kolkata");
    expect(problems).toEqual([]);
    expect(drafts).toHaveLength(1);
    const [order] = drafts;
    expect(order).toMatchObject({
      key: "#1001",
      orderNumber: "#1001",
      customerKey: "email:a@example.com",
      customerName: "A Buyer",
      financialStatus: "paid",
      fulfillmentStatus: "fulfilled",
      currency: "INR",
      subtotal: 1100,
      discountTotal: 100,
      shippingTotal: 50,
      taxTotal: 198,
      total: 1150,
      paymentType: "cod",
      shippingCity: "Pune",
      shippingState: "Maharashtra",
      shippingPincode: "411001",
      cancelledAt: null,
      refundedTotal: 0,
    });
    expect(order.orderDate.toISOString()).toBe("2026-09-01T08:53:45.000Z");
    expect(order.items).toEqual([
      { sku: "PEN-BLU", title: "Gel Pen Blue", quantity: 2, unitPrice: 550, discountAmount: 0, total: 1100 },
      { sku: "NB-A5", title: "Notebook A5", quantity: 1, unitPrice: 100, discountAmount: 0, total: 100 },
    ]);
  });

  it("uses the order id as the key when the export has one, and keeps orders apart", () => {
    const { drafts } = buildOrderDrafts(
      [row(2, { ...first.record, order_id: "5123" }), row(3, { ...second.record, order_id: "5123" }), row(4, { ...first.record, order_name: "#1002", order_id: "5124" })],
      "Asia/Kolkata",
    );
    expect(drafts.map((order) => [order.key, order.orderNumber, order.items.length])).toEqual([
      ["5123", "#1001", 2],
      ["5124", "#1002", 1],
    ]);
  });

  it("fills in what the export leaves out: totals from the line items, a day-start date from a date-only value", () => {
    const { drafts } = buildOrderDrafts(
      [row(2, { order_name: "#1", created_at: { date: "2026-09-03" }, item_quantity: 3, item_name: "Ruler", item_price: 40, item_discount: 20 })],
      "Asia/Kolkata",
    );
    expect(drafts[0]).toMatchObject({ subtotal: 100, discountTotal: 20, shippingTotal: 0, taxTotal: 0, total: 100, currency: "INR", paymentType: "unknown" });
    expect(drafts[0].orderDate.toISOString()).toBe("2026-09-02T18:30:00.000Z"); // midnight in India is 18:30 the day before in UTC
  });

  it("records a cancellation and a refund", () => {
    const { drafts } = buildOrderDrafts(
      [row(2, { ...first.record, cancelled_at: { date: "2026-09-02", instant: new Date("2026-09-02T05:00:00Z") }, refunded_amount: 1150 })],
      "Asia/Kolkata",
    );
    expect(drafts[0].cancelledAt?.toISOString()).toBe("2026-09-02T05:00:00.000Z");
    expect(drafts[0].refundedTotal).toBe(1150);
  });

  it("leaves out an order with no date or no items and says why, without dropping its neighbours", () => {
    const { drafts, problems } = buildOrderDrafts(
      [
        row(2, { order_name: "#7", item_quantity: 1, item_name: "Stapler", item_price: 90 }),
        row(3, { order_name: "#8", created_at: NOW }),
        first,
      ],
      "Asia/Kolkata",
    );
    expect(drafts.map((order) => order.key)).toEqual(["#1001"]);
    expect(problems).toEqual([
      { row: 2, message: "Order #7 has no order date on any of its rows, so it was left out." },
      { row: 3, message: "Order #8 has no line items, so it was left out." },
    ]);
  });

  it("makes anonymous orders when there is no email or phone", () => {
    const { drafts } = buildOrderDrafts([row(2, { ...first.record, email: null, phone: null })], "Asia/Kolkata");
    expect(drafts[0].customerKey).toBeNull();
  });

  it("keeps an order together when the id is filled on only some of its rows", () => {
    const { drafts } = buildOrderDrafts([row(2, { ...first.record, order_id: "5123" }), second], "Asia/Kolkata");
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ key: "5123", idKnown: true, orderNumber: "#1001" });
    expect(drafts[0].items).toHaveLength(2);
  });

  it("falls back to the order number when there is no id, and says so", () => {
    const { drafts } = buildOrderDrafts([first, second], "Asia/Kolkata");
    expect(drafts[0]).toMatchObject({ key: "#1001", idKnown: false });
  });

  it("doesn't trust an id Excel has turned into scientific notation, which would merge many orders into one", () => {
    const { drafts } = buildOrderDrafts(
      [row(2, { ...first.record, order_id: "5.1E+12" }), row(3, { ...first.record, order_name: "#1002", order_id: "5.1E+12" })],
      "Asia/Kolkata",
    );
    expect(drafts.map((order) => [order.key, order.idKnown])).toEqual([
      ["#1001", false],
      ["#1002", false],
    ]);
  });

  it("keeps two orders apart even if the file gives them the same id", () => {
    const { drafts } = buildOrderDrafts(
      [row(2, { ...first.record, order_id: "5123" }), row(3, { ...first.record, order_name: "#1002", order_id: "5123" })],
      "Asia/Kolkata",
    );
    expect(drafts.map((order) => order.key)).toEqual(["5123", "#1002"]);
  });
});

describe("who is a customer: emails and phone numbers that can identify one person", () => {
  it("accepts a real email, in any case and with spaces or angle brackets round it", () => {
    expect(usableEmail(" Asha.Rao@Gmail.com ")).toBe("asha.rao@gmail.com");
    expect(usableEmail("<priya@company.example>")).toBe("priya@company.example");
  });

  it("refuses blanks, text that isn't an address, and the placeholders people type to get past the form", () => {
    for (const value of [null, "", "  ", "n/a", "-", "none", "no email", "asha@", "@gmail.com", "asha@gmail", "a b@c.com", "a@b.com, c@d.com", "noemail@gmail.com", "na@yahoo.com", "none@hotmail.com", "dummy@gmail.com"]) {
      expect(usableEmail(value), String(value)).toBeNull();
    }
  });

  it("reads a phone number whichever way it is written, to its last ten digits", () => {
    for (const value of ["9812345678", "+91 98123 45678", "+91-9812345678", "098123 45678", "(+91) 98123-45678", "'9812345678"]) expect(usablePhone(value), value).toBe("9812345678");
  });

  it("refuses a phone number that can't identify one person", () => {
    for (const value of [null, "", "12345", "98123456", "9.81235E+09", "9.8E+09", "9999999999", "0000000000", "1111111111", "1234567890", "9876543210", "+91 99999 99999"]) {
      expect(usablePhone(value), String(value)).toBeNull();
    }
  });

  it("keys a buyer by email, else phone, else not at all, and never keys two strangers the same way", () => {
    expect(customerKeyOf("asha@gmail.com", "9812345678")).toBe("email:asha@gmail.com");
    expect(customerKeyOf("n/a", "+91 98123 45678")).toBe("phone:9812345678");
    expect(customerKeyOf("", "9999999999")).toBeNull();
    expect(customerKeyOf("none", "12345")).toBeNull();
    expect(customerKeyOf(null, "9.81235E+09")).toBeNull();
  });
});

describe("how an order was paid when Shopify's payment method is empty (GoKwik cash on delivery)", () => {
  it("reads the checkout's own note first, then a COD tag, and says it came through GoKwik", () => {
    expect(paymentFromCheckout("COD, GoKwik, ORDER_CONFIRMED", "gokwik_cid: abc\nPayment_Method: Cash on Delivery\nPayment_Sub_Method: COD")).toBe("Gokwik Cash on Delivery");
    expect(paymentFromCheckout("COD, GoKwik", null)).toBe("Gokwik Cash on Delivery");
    expect(paymentFromCheckout("cod", "")).toBe("Cash on Delivery");
    expect(paymentFromCheckout("GoKwik", "Payment_Method: UPI")).toBe("Gokwik UPI");
  });

  it("guesses nothing when the order says nothing", () => {
    expect(paymentFromCheckout(null, null)).toBeNull();
    expect(paymentFromCheckout("GoKwik, VIP", "utm_source: google")).toBeNull();
    expect(paymentFromCheckout("Decode, Recode", null)).toBeNull(); // "cod" inside another word is not the COD tag
  });

  it("classifies the result as cash on delivery or prepaid", () => {
    expect(classifyPayment(paymentFromCheckout("COD, GoKwik", null))).toBe("cod");
    expect(classifyPayment(paymentFromCheckout("GoKwik", "Payment_Method: UPI"))).toBe("prepaid");
  });

  it("is used only when Shopify's own payment method is empty", () => {
    const base = { order_name: "#1", created_at: NOW, total: 100, subtotal: 100, item_quantity: 1, item_price: 100, item_name: "Pen", tags: "COD, GoKwik", note_attributes: "Payment_Method: Cash on Delivery" };
    const blank = buildOrderDrafts([{ rowNumber: 2, record: rec({ ...base }) }], "Asia/Kolkata").drafts[0];
    expect([blank.paymentMethod, blank.paymentType]).toEqual(["Gokwik Cash on Delivery", "cod"]);
    const stated = buildOrderDrafts([{ rowNumber: 2, record: rec({ ...base, payment_method: "Gokwik UPI" }) }], "Asia/Kolkata").drafts[0];
    expect([stated.paymentMethod, stated.paymentType]).toEqual(["Gokwik UPI", "prepaid"]);
  });
});
