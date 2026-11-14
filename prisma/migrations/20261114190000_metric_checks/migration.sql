-- CreateTable
CREATE TABLE "metric_checks" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "dashboard_value" DECIMAL(16,2) NOT NULL,
    "source_value" DECIMAL(16,2) NOT NULL,
    "difference" DECIMAL(16,2) NOT NULL,
    "tolerance" DECIMAL(16,2) NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "source_report" TEXT NOT NULL,
    "checked_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metric_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "metric_checks_business_id_source_period_from_period_to_idx" ON "metric_checks"("business_id", "source", "period_from", "period_to");

-- AddForeignKey
ALTER TABLE "metric_checks" ADD CONSTRAINT "metric_checks_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metric_checks" ADD CONSTRAINT "metric_checks_checked_by_fkey" FOREIGN KEY ("checked_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
