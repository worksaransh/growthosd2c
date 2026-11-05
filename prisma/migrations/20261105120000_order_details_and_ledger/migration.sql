-- CreateEnum
CREATE TYPE "EffectAction" AS ENUM ('created', 'updated');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "name" TEXT,
ADD COLUMN     "phone" TEXT;

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "title" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "cancelled_at" TIMESTAMP(3),
ADD COLUMN     "discount_codes" TEXT,
ADD COLUMN     "payment_method" TEXT,
ADD COLUMN     "payment_type" TEXT,
ADD COLUMN     "refunded_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "shipping_city" TEXT,
ADD COLUMN     "shipping_pincode" TEXT,
ADD COLUMN     "shipping_state" TEXT;

-- CreateTable
CREATE TABLE "import_effects" (
    "id" TEXT NOT NULL,
    "import_id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" "EffectAction" NOT NULL,
    "before" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_effects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "import_effects_import_id_entity_idx" ON "import_effects"("import_id", "entity");

-- CreateIndex
CREATE UNIQUE INDEX "import_effects_import_id_entity_entity_id_key" ON "import_effects"("import_id", "entity", "entity_id");

-- CreateIndex
CREATE INDEX "orders_business_id_payment_type_idx" ON "orders"("business_id", "payment_type");

-- AddForeignKey
ALTER TABLE "import_effects" ADD CONSTRAINT "import_effects_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
