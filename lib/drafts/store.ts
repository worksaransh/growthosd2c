// Shopify draft orders, kept per brand and replaced by id on every read (a draft changes status when it is invoiced or completed).
import type { PrismaClient } from "@/generated/prisma/client";

export type DraftRow = {
  id: string; name: string; status: string; createdAt: string; updatedAt: string; completedAt: string | null; invoiceSentAt: string | null;
  subtotal: number; discount: number; total: number; orderId: string | null; tags: string | null;
};

export async function saveDrafts(db: PrismaClient, businessId: string, incoming: readonly DraftRow[]): Promise<number> {
  if (incoming.length === 0) return 0;
  const data = incoming.map((d) => ({
    businessId, shopifyDraftId: d.id, name: d.name, status: d.status, createdAt: new Date(d.createdAt), updatedAt: new Date(d.updatedAt),
    completedAt: d.completedAt ? new Date(d.completedAt) : null, invoiceSentAt: d.invoiceSentAt ? new Date(d.invoiceSentAt) : null,
    subtotal: d.subtotal, discountTotal: d.discount, total: d.total, shopifyOrderId: d.orderId, tags: d.tags,
  }));
  await db.$transaction(async (tx) => {
    await tx.draftOrder.deleteMany({ where: { businessId, shopifyDraftId: { in: data.map((d) => d.shopifyDraftId) } } });
    await tx.draftOrder.createMany({ data });
  });
  return data.length;
}
