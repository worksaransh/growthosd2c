// A person's right to see what is held about them, and to have it removed. Both work from an email address or
// phone number within ONE brand. Erasing blanks the person's identity on the customer and their orders' delivery
// place (the orders and their money stay, so revenue and profit are unchanged) and empties any uploaded raw row
// that mentions them. It is recorded in the activity log without the person's details.
import { emailKey, phoneKey } from "@/lib/abandoned/buyer-key";
import { recordAudit } from "@/lib/audit";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

const clean = (s: string) => s.trim();

export type CustomerExport = {
  customers: { id: string; email: string | null; name: string | null; phone: string | null; firstOrderAt: Date | null }[];
  orders: { orderNumber: string; orderDate: Date; total: string; shippingCity: string | null; shippingState: string | null; shippingPincode: string | null }[];
};

function where(businessId: string, identifier: string): Prisma.CustomerWhereInput {
  const id = clean(identifier);
  return { businessId, OR: [{ email: { equals: id, mode: "insensitive" } }, { phone: id }] };
}

export async function exportCustomerData(db: PrismaClient, businessId: string, identifier: string): Promise<CustomerExport> {
  if (!clean(identifier)) return { customers: [], orders: [] };
  const found = await db.customer.findMany({
    where: where(businessId, identifier),
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      firstOrderAt: true,
      orders: { select: { orderNumber: true, orderDate: true, total: true, shippingCity: true, shippingState: true, shippingPincode: true }, orderBy: { orderDate: "asc" } },
    },
  });
  return {
    customers: found.map((c) => ({ id: c.id, email: c.email, name: c.name, phone: c.phone, firstOrderAt: c.firstOrderAt })),
    orders: found.flatMap((c) => c.orders.map((o) => ({ ...o, total: o.total.toString() }))),
  };
}

/** The buyer fingerprints of these phones/emails; none when the app has no secret to make them with (then no lead could have been made either). */
function fingerprints(needles: readonly string[]): string[] {
  try {
    return [...new Set(needles.flatMap((n) => [phoneKey(n), emailKey(n)]).filter((k): k is string => !!k))];
  } catch {
    return [];
  }
}

export type ErasureResult = { customers: number; orders: number; rawRows: number };

export async function eraseCustomer(db: PrismaClient, businessId: string, identifier: string, userId: string | null): Promise<ErasureResult> {
  const id = clean(identifier);
  if (!id) return { customers: 0, orders: 0, rawRows: 0 };
  return db.$transaction(async (tx) => {
    const found = await tx.customer.findMany({ where: where(businessId, id), select: { id: true, email: true, phone: true } });
    if (found.length === 0) return { customers: 0, orders: 0, rawRows: 0 };
    const ids = found.map((c) => c.id);
    const needles = [...new Set([id, ...found.flatMap((c) => [c.email, c.phone]).filter((v): v is string => !!v)])];
    const orders = await tx.order.updateMany({ where: { businessId, customerId: { in: ids } }, data: { shippingCity: null, shippingState: null, shippingPincode: null } });
    await tx.customer.updateMany({ where: { id: { in: ids } }, data: { email: null, name: null, phone: null } });
    // Raw rows of this brand's uploads that mention the person.
    const patterns = needles.map((n) => `%${n.replace(/[\\%_]/g, "\\$&")}%`);
    const rawRows = await tx.$executeRaw`
      UPDATE raw_records SET raw_json = '{}'::jsonb
      WHERE import_id IN (SELECT id FROM imports WHERE business_id = ${businessId})
        AND raw_json::text ILIKE ANY (${patterns}::text[])`;
    // The sales team's call list and the cart fingerprints hold the same person by their phone/email: take them out too.
    const keys = fingerprints(needles);
    const leads = keys.length ? (await tx.cartLead.deleteMany({ where: { businessId, buyerKey: { in: keys } } })).count : 0;
    if (keys.length) await tx.abandonedCart.updateMany({ where: { businessId, OR: [{ phoneKey: { in: keys } }, { emailKey: { in: keys } }] }, data: { phoneKey: null, emailKey: null } });
    await recordAudit(tx, { businessId, userId, action: "customer.erase", entity: "customer", entityId: ids[0], after: { customers: ids.length, orders: orders.count, rawRows, leads } });
    return { customers: ids.length, orders: orders.count, rawRows };
  });
}
