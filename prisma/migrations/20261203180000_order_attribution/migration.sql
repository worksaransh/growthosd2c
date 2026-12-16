-- CreateTable
CREATE TABLE "order_attribution" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "shopify_order_id" TEXT NOT NULL,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "days_to_conversion" INTEGER,
    "first_channel" TEXT,
    "first_source" TEXT,
    "first_medium" TEXT,
    "first_campaign" TEXT,
    "last_channel" TEXT,
    "last_source" TEXT,
    "last_medium" TEXT,
    "last_campaign" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_attribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_attribution_business_id_shopify_order_id_key" ON "order_attribution"("business_id", "shopify_order_id");

-- AddForeignKey
ALTER TABLE "order_attribution" ADD CONSTRAINT "order_attribution_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
