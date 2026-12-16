// Abandoned carts read as a customer list: which buyers left more than one cart, which carts were followed by an order anyway, and which known customers still have a cart open.
// A cart is tied to a buyer by the salted fingerprint of the phone (or email) it carried (lib/abandoned/buyer-key.ts); an order is tied the same way through its customer's phone
// or email. A cart with neither, or a buyer who has never ordered, stays unmatched and is counted as such: nothing is guessed.
import { db } from "@/lib/db";
import { emailKey, phoneKey } from "@/lib/abandoned/buyer-key";
import type { Window } from "./period";

export type CartIn = { id: string; createdAt: Date; amount: number; product: string | null; dropStage: string | null; phoneKey: string | null; emailKey: string | null };
export type CustomerIn = { id: string; name: string | null; phone: string | null; phoneKey: string | null; emailKey: string | null };
export type OrderIn = { customerId: string; orderDate: Date; total: number };

export type CartOutcome = "bought_after" | "customer_no_order_since" | "not_a_customer" | "no_contact";

export type CartCrm = {
  carts: number;
  value: number;
  buyers: number;
  repeatBuyers: number;
  repeatCarts: number;
  /** Per outcome: carts and their value. */
  outcomes: Record<CartOutcome, { carts: number; value: number }>;
  repeat: RepeatBuyer[];
  followUps: FollowUp[];
};

export type RepeatBuyer = { id: string; name: string | null; phone: string | null; carts: number; value: number; lastAt: Date; products: string[]; boughtAfter: boolean; pastOrders: number };
export type FollowUp = { id: string; name: string | null; phone: string | null; value: number; product: string | null; stage: string | null; at: Date; pastOrders: number; cartsLeft: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Pure: carts of a period set against the brand's customers and orders. `now` is only for the future-dated guard. */
export function crmOf(carts: readonly CartIn[], customers: readonly CustomerIn[], orders: readonly OrderIn[], limit = 25): CartCrm {
  const byPhone = new Map<string, CustomerIn>();
  const byEmail = new Map<string, CustomerIn>();
  for (const c of customers) {
    if (c.phoneKey) byPhone.set(c.phoneKey, c);
    if (c.emailKey) byEmail.set(c.emailKey, c);
  }
  const ordersOf = new Map<string, OrderIn[]>();
  for (const o of orders) ordersOf.set(o.customerId, [...(ordersOf.get(o.customerId) ?? []), o]);

  const outcomes: CartCrm["outcomes"] = { bought_after: { carts: 0, value: 0 }, customer_no_order_since: { carts: 0, value: 0 }, not_a_customer: { carts: 0, value: 0 }, no_contact: { carts: 0, value: 0 } };
  type Group = { id: string; cust: CustomerIn | null; carts: CartIn[] };
  const groups = new Map<string, Group>();
  const outcomeOf = new Map<string, CartOutcome>();

  for (const cart of carts) {
    const cust = (cart.phoneKey && byPhone.get(cart.phoneKey)) || (cart.emailKey && byEmail.get(cart.emailKey)) || null;
    const identity = cart.phoneKey ?? cart.emailKey;
    let outcome: CartOutcome;
    if (!identity) outcome = "no_contact";
    else if (!cust) outcome = "not_a_customer";
    else outcome = (ordersOf.get(cust.id) ?? []).some((o) => o.orderDate >= cart.createdAt) ? "bought_after" : "customer_no_order_since";
    outcomeOf.set(cart.id, outcome);
    outcomes[outcome].carts += 1;
    outcomes[outcome].value = r2(outcomes[outcome].value + cart.amount);
    if (identity) {
      const key = cust ? `c:${cust.id}` : `k:${identity}`;
      const g = groups.get(key) ?? { id: key, cust, carts: [] };
      g.carts.push(cart);
      groups.set(key, g);
    }
  }

  const all = [...groups.values()];
  const repeatGroups = all.filter((g) => g.carts.length >= 2);
  const repeat: RepeatBuyer[] = repeatGroups
    .map((g) => {
      const mine = ordersOf.get(g.cust?.id ?? "") ?? [];
      const last = g.carts.reduce((a, c) => (c.createdAt > a ? c.createdAt : a), g.carts[0].createdAt);
      const first = g.carts.reduce((a, c) => (c.createdAt < a ? c.createdAt : a), g.carts[0].createdAt);
      return {
        id: g.id,
        name: g.cust?.name ?? null,
        phone: g.cust?.phone ?? null,
        carts: g.carts.length,
        value: r2(g.carts.reduce((a, c) => a + c.amount, 0)),
        lastAt: last,
        products: [...new Set(g.carts.map((c) => c.product).filter((p): p is string => !!p))].slice(0, 3),
        boughtAfter: mine.some((o) => o.orderDate >= first),
        pastOrders: mine.length,
      };
    })
    .sort((a, b) => b.carts - a.carts || b.value - a.value)
    .slice(0, limit);

  // Known customers whose cart is still not followed by an order: the people worth a message or a call. One row per customer, their latest cart.
  const followUps: FollowUp[] = all
    .filter((g) => g.cust && g.carts.some((c) => outcomeOf.get(c.id) === "customer_no_order_since"))
    .map((g) => {
      const open = g.carts.filter((c) => outcomeOf.get(c.id) === "customer_no_order_since");
      const latest = open.reduce((a, c) => (c.createdAt > a.createdAt ? c : a), open[0]);
      return { id: g.id, name: g.cust!.name, phone: g.cust!.phone, value: r2(open.reduce((a, c) => a + c.amount, 0)), product: latest.product, stage: latest.dropStage, at: latest.createdAt, pastOrders: (ordersOf.get(g.cust!.id) ?? []).length, cartsLeft: open.length };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);

  const withId = all.length;
  return {
    carts: carts.length,
    value: r2(carts.reduce((a, c) => a + c.amount, 0)),
    buyers: withId,
    repeatBuyers: repeatGroups.length,
    repeatCarts: repeatGroups.reduce((a, g) => a + g.carts.length, 0),
    outcomes,
    repeat,
    followUps,
  };
}

export async function cartCrm(businessId: string, w: Window): Promise<CartCrm> {
  const rows = await db.abandonedCart.findMany({ where: { businessId, createdAt: { gte: w.start, lt: w.end } }, select: { id: true, createdAt: true, amount: true, product: true, dropStage: true, phoneKey: true, emailKey: true } });
  const carts: CartIn[] = rows.map((r) => ({ ...r, amount: Number(r.amount) }));
  const customers = (await db.customer.findMany({ where: { businessId }, select: { id: true, name: true, phone: true, email: true } })).map((c) => ({ id: c.id, name: c.name, phone: c.phone, phoneKey: phoneKey(c.phone), emailKey: emailKey(c.email) }));
  const known = new Set(carts.flatMap((c) => [c.phoneKey, c.emailKey]).filter((k): k is string => !!k));
  const matched = customers.filter((c) => (c.phoneKey && known.has(c.phoneKey)) || (c.emailKey && known.has(c.emailKey)));
  const orders = matched.length
    ? (await db.order.findMany({ where: { businessId, cancelledAt: null, customerId: { in: matched.map((c) => c.id) } }, select: { customerId: true, orderDate: true, total: true } })).map((o) => ({ customerId: o.customerId as string, orderDate: o.orderDate, total: Number(o.total) }))
    : [];
  return crmOf(carts, matched, orders);
}

/** How many carts in the period carry a buyer fingerprint at all: when this is 0 the report was read before matching existed and needs reading again. */
export async function cartsWithContact(businessId: string, w: Window): Promise<number> {
  return db.abandonedCart.count({ where: { businessId, createdAt: { gte: w.start, lt: w.end }, OR: [{ phoneKey: { not: null } }, { emailKey: { not: null } }] } });
}
