-- Shipments become one row per parcel for a business, whether or not its order is known (matched by order reference when
-- the figures are worked out), with the fields the Operations screens need. No importer existed before this, so the
-- table is empty and adding a required column is safe.

-- AlterEnum
ALTER TYPE "ShipmentStatus" ADD VALUE 'lost';

-- DropForeignKey
ALTER TABLE "shipments" DROP CONSTRAINT "shipments_order_id_fkey";

-- DropForeignKey
ALTER TABLE "shipments" DROP CONSTRAINT "shipments_warehouse_id_fkey";

-- DropIndex
DROP INDEX "shipments_courier_awb_key";

-- DropIndex
DROP INDEX "shipments_order_id_idx";

-- AlterTable
ALTER TABLE "shipments" DROP COLUMN "order_id",
DROP COLUMN "warehouse_id",
ADD COLUMN     "business_id" TEXT NOT NULL,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "cod_amount" DECIMAL(14,2),
ADD COLUMN     "cod_fee" DECIMAL(14,2),
ADD COLUMN     "cod_remittance_ref" TEXT,
ADD COLUMN     "cod_remitted_at" TIMESTAMP(3),
ADD COLUMN     "delivered_at" TIMESTAMP(3),
ADD COLUMN     "ndr_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ndr_reason" TEXT,
ADD COLUMN     "order_ref" TEXT,
ADD COLUMN     "order_value" DECIMAL(14,2),
ADD COLUMN     "other_charges" DECIMAL(14,2),
ADD COLUMN     "payment_type" TEXT,
ADD COLUMN     "pincode" TEXT,
ADD COLUMN     "raw_status" TEXT,
ADD COLUMN     "rto_at" TIMESTAMP(3),
ADD COLUMN     "rto_cost" DECIMAL(14,2),
ADD COLUMN     "rto_delivered_at" TIMESTAMP(3),
ADD COLUMN     "state" TEXT,
ADD COLUMN     "total_charges" DECIMAL(14,2),
ADD COLUMN     "updated_by_import_id" TEXT,
ADD COLUMN     "warehouse_name" TEXT,
ADD COLUMN     "zone" TEXT;

-- CreateIndex
CREATE INDEX "shipments_business_id_shipped_at_idx" ON "shipments"("business_id", "shipped_at");

-- CreateIndex
CREATE INDEX "shipments_business_id_status_idx" ON "shipments"("business_id", "status");

-- CreateIndex
CREATE INDEX "shipments_business_id_order_ref_idx" ON "shipments"("business_id", "order_ref");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_business_id_awb_key" ON "shipments"("business_id", "awb");

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

