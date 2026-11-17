-- CreateTable
CREATE TABLE "monthly_plans" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "orders" INTEGER NOT NULL,
    "aov" DECIMAL(14,2) NOT NULL,
    "marketing_percent" DECIMAL(6,2),
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "monthly_plans_business_id_month_key" ON "monthly_plans"("business_id", "month");

-- AddForeignKey
ALTER TABLE "monthly_plans" ADD CONSTRAINT "monthly_plans_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_plans" ADD CONSTRAINT "monthly_plans_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
