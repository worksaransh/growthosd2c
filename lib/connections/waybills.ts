// Which parcels a courier that is asked one parcel at a time (Delhivery) is asked about: the brand's own open parcels with that courier, and the tracking
// numbers on its last 90 days of Shopify orders that no parcel exists for yet. Newest first. A tracking number that turns out not to be this courier's
// gets no answer and no parcel, so it is asked about again next time until it is 90 days old; the cap per sync keeps that cheap.
import { Prisma, type PrismaClient } from "@/generated/prisma/client";

export async function waybillsToTrack(db: Pick<PrismaClient, "$queryRaw">, businessId: string, courier: string, limit = 1500): Promise<string[]> {
  const rows = await db.$queryRaw<{ awb: string }[]>(Prisma.sql`
    SELECT awb FROM (
      SELECT sh.awb AS awb, COALESCE(sh.shipped_at, now()) AS at
      FROM shipments sh
      WHERE sh.business_id = ${businessId} AND sh.status IN ('shipped', 'in_transit', 'ndr') AND sh.courier ILIKE ${`%${courier}%`}
      UNION
      SELECT x.awb, x.at
      FROM (
        SELECT unnest(string_to_array(o.tracking_numbers, ' ')) AS awb, o.order_date AS at
        FROM orders o
        WHERE o.business_id = ${businessId} AND o.tracking_numbers IS NOT NULL AND o.tracking_numbers <> '' AND o.order_date > now() - interval '90 days'
      ) x
      WHERE NOT EXISTS (SELECT 1 FROM shipments s WHERE s.business_id = ${businessId} AND s.awb = x.awb)
    ) t
    WHERE awb <> ''
    ORDER BY at DESC
    LIMIT ${limit}`);
  return [...new Set(rows.map((row) => row.awb))];
}
