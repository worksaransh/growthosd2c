-- The Shopify product catalog: every product and variant, sold or not.
ALTER TABLE "products" ADD COLUMN "status" TEXT, ADD COLUMN "handle" TEXT, ADD COLUMN "image_url" TEXT;
ALTER TABLE "variants" ADD COLUMN "title" TEXT, ADD COLUMN "compare_at_price" DECIMAL(14,2);
