-- CreateTable
CREATE TABLE "clarity_insights" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "breakdown" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clarity_insights_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clarity_insights_business_id_day_breakdown_idx" ON "clarity_insights"("business_id", "day", "breakdown");

-- AddForeignKey
ALTER TABLE "clarity_insights" ADD CONSTRAINT "clarity_insights_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
