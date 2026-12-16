-- Payments become a gateway's own records: transactions belong to a business (not to an order, so failed and unmatched
-- attempts are kept), with the fee, tax and settlement fields, plus refund and settlement tables. No importer existed
-- before this, so the transactions table is empty and adding a required column is safe.

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransactionStatus" ADD VALUE 'pending';
ALTER TYPE "TransactionStatus" ADD VALUE 'cancelled';
ALTER TYPE "TransactionStatus" ADD VALUE 'chargeback';

-- DropForeignKey
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_order_id_fkey";

-- DropIndex
DROP INDEX "transactions_gateway_gateway_transaction_id_key";

-- DropIndex
DROP INDEX "transactions_order_id_idx";

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "payment_reference" TEXT;

-- AlterTable
ALTER TABLE "transactions" DROP COLUMN "order_id",
ADD COLUMN     "bank" TEXT,
ADD COLUMN     "business_id" TEXT NOT NULL,
ADD COLUMN     "created_by_import_id" TEXT,
ADD COLUMN     "customer_email" TEXT,
ADD COLUMN     "failure_reason" TEXT,
ADD COLUMN     "gateway_tax" DECIMAL(14,2),
ADD COLUMN     "merchant_txn_id" TEXT,
ADD COLUMN     "order_ref" TEXT,
ADD COLUMN     "raw_status" TEXT,
ADD COLUMN     "settled_at" TIMESTAMP(3),
ADD COLUMN     "settlement_amount" DECIMAL(14,2),
ADD COLUMN     "settlement_ref" TEXT,
ADD COLUMN     "updated_by_import_id" TEXT;

-- CreateTable
CREATE TABLE "payment_refunds" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "gateway" TEXT NOT NULL,
    "refund_key" TEXT NOT NULL,
    "gateway_transaction_id" TEXT,
    "merchant_txn_id" TEXT,
    "order_ref" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "refunded_at" TIMESTAMP(3) NOT NULL,
    "raw_status" TEXT,
    "reason" TEXT,
    "created_by_import_id" TEXT,
    "updated_by_import_id" TEXT,

    CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_settlements" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "gateway" TEXT NOT NULL,
    "settlement_key" TEXT NOT NULL,
    "settled_at" TIMESTAMP(3) NOT NULL,
    "gross_amount" DECIMAL(14,2),
    "fees" DECIMAL(14,2),
    "tax" DECIMAL(14,2),
    "refunds_adjusted" DECIMAL(14,2),
    "net_amount" DECIMAL(14,2) NOT NULL,
    "transaction_count" INTEGER,
    "raw_status" TEXT,
    "created_by_import_id" TEXT,
    "updated_by_import_id" TEXT,

    CONSTRAINT "payment_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_refunds_business_id_refunded_at_idx" ON "payment_refunds"("business_id", "refunded_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_business_id_gateway_refund_key_key" ON "payment_refunds"("business_id", "gateway", "refund_key");

-- CreateIndex
CREATE INDEX "payment_settlements_business_id_settled_at_idx" ON "payment_settlements"("business_id", "settled_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_settlements_business_id_gateway_settlement_key_key" ON "payment_settlements"("business_id", "gateway", "settlement_key");

-- CreateIndex
CREATE INDEX "transactions_business_id_transacted_at_idx" ON "transactions"("business_id", "transacted_at");

-- CreateIndex
CREATE INDEX "transactions_business_id_status_idx" ON "transactions"("business_id", "status");

-- CreateIndex
CREATE INDEX "transactions_business_id_order_ref_idx" ON "transactions"("business_id", "order_ref");

-- CreateIndex
CREATE INDEX "transactions_business_id_merchant_txn_id_idx" ON "transactions"("business_id", "merchant_txn_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_business_id_gateway_gateway_transaction_id_key" ON "transactions"("business_id", "gateway", "gateway_transaction_id");

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_settlements" ADD CONSTRAINT "payment_settlements_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

