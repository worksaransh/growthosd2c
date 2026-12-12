-- CreateTable
CREATE TABLE "draft_orders" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "shopify_draft_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "completed_at" TIMESTAMP(3),
    "invoice_sent_at" TIMESTAMP(3),
    "subtotal" DECIMAL(14,2) NOT NULL,
    "discount_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "shopify_order_id" TEXT,
    "tags" TEXT,

    CONSTRAINT "draft_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "draft_orders_business_id_shopify_draft_id_key" ON "draft_orders"("business_id", "shopify_draft_id");

-- CreateIndex
CREATE INDEX "draft_orders_business_id_created_at_idx" ON "draft_orders"("business_id", "created_at");

-- AddForeignKey
ALTER TABLE "draft_orders" ADD CONSTRAINT "draft_orders_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
