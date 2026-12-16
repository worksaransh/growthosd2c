-- AlterTable
ALTER TABLE "orders" ADD COLUMN "tracking_numbers" TEXT;

-- AlterTable
ALTER TABLE "shipments" ADD COLUMN "linked_order_id" TEXT;

-- CreateIndex
CREATE INDEX "shipments_business_id_linked_order_id_idx" ON "shipments"("business_id", "linked_order_id");
