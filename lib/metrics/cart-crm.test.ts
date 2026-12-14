import { describe, expect, it } from "vitest";
import { emailKey, normalizePhone, phoneKey } from "@/lib/abandoned/buyer-key";
import { crmOf, type CartIn, type CustomerIn } from "./cart-crm";
import { tierOf } from "./duplicate-orders";

process.env.AUTH_SECRET = "test-secret";

const day = (d: number) => new Date(Date.UTC(2026, 9, d));
const cart = (id: string, d: number, amount: number, phone: string | null, email: string | null = null): CartIn => ({ id, createdAt: day(d), amount, product: "Pen", dropStage: "Payment Page", phoneKey: phoneKey(phone), emailKey: emailKey(email) });
const cust = (id: string, phone: string | null, email: string | null = null): CustomerIn => ({ id, name: `N-${id}`, phone, phoneKey: phoneKey(phone), emailKey: emailKey(email) });

describe("buyer keys", () => {
  it("is the same for one phone however it is typed, and never the number", () => {
    expect(normalizePhone("+91 98765-43210")).toBe("9876543210");
    expect(phoneKey("+91 98765 43210")).toBe(phoneKey("09876543210"));
    expect(phoneKey("9876543210")).not.toContain("9876543210");
    expect(phoneKey("12345")).toBeNull();
    expect(emailKey(" A@B.com ")).toBe(emailKey("a@b.com"));
    expect(emailKey("nope")).toBeNull();
  });
});

describe("crmOf", () => {
  const customers = [cust("c1", "98765 43210"), cust("c2", null, "x@y.com"), cust("c3", "9111111111")];
  const orders = [
    { customerId: "c1", orderDate: day(12), total: 500 },
    { customerId: "c3", orderDate: day(1), total: 300 },
  ];
  const carts = [
    cart("a", 10, 400, "+919876543210"), // c1, ordered on the 12th: bought afterwards
    cart("b", 11, 100, "9876543210"), // c1 again: second cart, same buyer
    cart("c", 5, 250, null, "X@Y.com"), // c2 by email, never ordered
    cart("d", 6, 700, "9111111111"), // c3 ordered before the cart only
    cart("e", 7, 90, "8000000000"), // nobody
    cart("f", 8, 60, null), // no contact
  ];
  const r = crmOf(carts, customers, orders);

  it("classifies each cart once", () => {
    expect(r.outcomes.bought_after).toEqual({ carts: 2, value: 500 });
    expect(r.outcomes.customer_no_order_since).toEqual({ carts: 2, value: 950 });
    expect(r.outcomes.not_a_customer).toEqual({ carts: 1, value: 90 });
    expect(r.outcomes.no_contact).toEqual({ carts: 1, value: 60 });
    expect(r.carts).toBe(6);
  });
  it("counts a buyer with two carts, matched across phone formats", () => {
    expect(r.buyers).toBe(4);
    expect(r.repeatBuyers).toBe(1);
    expect(r.repeat[0]).toMatchObject({ name: "N-c1", carts: 2, value: 500, boughtAfter: true, pastOrders: 1 });
  });
  it("lists known customers with an open cart, largest first, and not the ones who bought", () => {
    expect(r.followUps.map((f) => f.name)).toEqual(["N-c3", "N-c2"]);
    expect(r.followUps[0]).toMatchObject({ value: 700, pastOrders: 1 });
  });
});

describe("tierOf", () => {
  it("separates a double click from a possible second order", () => {
    expect(tierOf(2, true)).toBe("likely");
    expect(tierOf(2, false)).toBe("possible");
    expect(tierOf(300, true)).toBe("possible");
    expect(tierOf(2000, true)).toBeNull();
  });
});
