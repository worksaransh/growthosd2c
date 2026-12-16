-- CreateTable
CREATE TABLE "abandoned_carts" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "gokwik_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,
    "last_activity_at" TIMESTAMP(3),
    "amount" DECIMAL(14,2) NOT NULL,
    "discount_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "drop_stage" TEXT,
    "product" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "channel" TEXT,
    "landing_page" TEXT,
    "referrer" TEXT,
    "discount_code" TEXT,
    "risk_flag" TEXT,
    "customer_type" TEXT,

    CONSTRAINT "abandoned_carts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "abandoned_carts_business_id_gokwik_id_key" ON "abandoned_carts"("business_id", "gokwik_id");

-- CreateIndex
CREATE INDEX "abandoned_carts_business_id_created_at_idx" ON "abandoned_carts"("business_id", "created_at");

-- AddForeignKey
ALTER TABLE "abandoned_carts" ADD CONSTRAINT "abandoned_carts_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
