-- CreateTable
CREATE TABLE "monthly_costs" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "line_key" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "invoice_total" DECIMAL(14,2),
    "share_percent" DECIMAL(6,2),
    "invoice_ref" TEXT,
    "note" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_costs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "monthly_costs_business_id_month_line_key_key" ON "monthly_costs"("business_id", "month", "line_key");

-- AddForeignKey
ALTER TABLE "monthly_costs" ADD CONSTRAINT "monthly_costs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_costs" ADD CONSTRAINT "monthly_costs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
