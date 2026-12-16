-- Stock levels: what a stock file said was in stock for each SKU, place and day (Shopify's Inventory export, Prozo's stock report). Nothing
-- existed for this before, so nothing needs backfilling. A quantity a file doesn't carry is NULL, never zero.

-- CreateTable
CREATE TABLE "stock_levels" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "sku_key" TEXT NOT NULL,
    "title" TEXT,
    "location" TEXT NOT NULL DEFAULT '',
    "on_hand" INTEGER,
    "available" INTEGER,
    "committed" INTEGER,
    "incoming" INTEGER,
    "unavailable" INTEGER,
    "as_of_date" DATE NOT NULL,
    "created_by_import_id" TEXT,
    "updated_by_import_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_levels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_levels_business_id_as_of_date_idx" ON "stock_levels"("business_id", "as_of_date");

-- CreateIndex
CREATE INDEX "stock_levels_business_id_sku_key_idx" ON "stock_levels"("business_id", "sku_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_levels_business_id_source_sku_key_location_as_of_date_key" ON "stock_levels"("business_id", "source", "sku_key", "location", "as_of_date");

-- AddForeignKey
ALTER TABLE "stock_levels" ADD CONSTRAINT "stock_levels_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
