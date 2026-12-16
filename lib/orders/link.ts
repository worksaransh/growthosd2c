// Tying parcels to their Shopify orders by tracking number. A courier report's own order reference is often not the Shopify order (Prozo writes its own
// reference), but Shopify keeps each fulfilled order's tracking numbers, and a parcel's AWB is one of them. Run after orders or parcels load, so whichever
// arrives second completes the link. It only ever fills `linked_order_id`; the report's own order reference is never overwritten.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

/** Links every parcel of the brand whose AWB is on one of its orders' tracking numbers. Returns how many links were added or changed. */
export async function linkParcelsToOrders(db: Db, businessId: string): Promise<number> {
  return db.$executeRaw`
    UPDATE shipments sh SET linked_order_id = x.sid
    FROM (
      SELECT o.shopify_order_id AS sid, unnest(string_to_array(o.tracking_numbers, ' ')) AS awb
      FROM orders o WHERE o.business_id = ${businessId} AND o.tracking_numbers IS NOT NULL AND o.tracking_numbers <> ''
    ) x
    WHERE sh.business_id = ${businessId} AND sh.awb = x.awb AND sh.linked_order_id IS DISTINCT FROM x.sid`;
}
