// Shopify's product catalog, kept per brand: every product and its variants, sold or not. A read replaces what was known about each product it names, and drops
// the variants Shopify no longer lists for it. A product Shopify no longer returns at all is left as it was (it may simply be beyond a partial read).
import type { PrismaClient } from "@/generated/prisma/client";

export type CatalogVariant = { id: string; sku: string | null; title: string | null; price: number; compareAtPrice: number | null };
export type CatalogProduct = { id: string; title: string; handle: string | null; status: string | null; productType: string | null; vendor: string | null; imageUrl: string | null; variants: CatalogVariant[] };

export async function saveCatalog(db: PrismaClient, businessId: string, incoming: readonly CatalogProduct[]): Promise<number> {
  for (const p of incoming) {
    await db.$transaction(async (tx) => {
      const product = await tx.product.upsert({
        where: { businessId_shopifyProductId: { businessId, shopifyProductId: p.id } },
        create: { businessId, shopifyProductId: p.id, title: p.title, category: p.productType, vendor: p.vendor, status: p.status, handle: p.handle, imageUrl: p.imageUrl },
        update: { title: p.title, category: p.productType, vendor: p.vendor, status: p.status, handle: p.handle, imageUrl: p.imageUrl },
      });
      for (const v of p.variants) {
        const data = { sku: v.sku, title: v.title, price: v.price, compareAtPrice: v.compareAtPrice };
        await tx.variant.upsert({ where: { productId_shopifyVariantId: { productId: product.id, shopifyVariantId: v.id } }, create: { productId: product.id, shopifyVariantId: v.id, ...data }, update: data });
      }
      await tx.variant.deleteMany({ where: { productId: product.id, shopifyVariantId: { notIn: p.variants.map((v) => v.id) }, orderItems: { none: {} }, inventory: { none: {} }, inventoryMovement: { none: {} } } });
    });
  }
  return incoming.length;
}
