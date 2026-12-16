-- CreateTable
CREATE TABLE "web_traffic_daily" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'ga4',
    "day" DATE NOT NULL,
    "channel" TEXT NOT NULL,
    "sessions" INTEGER NOT NULL DEFAULT 0,
    "users" INTEGER NOT NULL DEFAULT 0,
    "engaged_sessions" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "revenue" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "web_traffic_daily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "web_traffic_daily_business_id_day_idx" ON "web_traffic_daily"("business_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "web_traffic_daily_business_id_source_day_channel_key" ON "web_traffic_daily"("business_id", "source", "day", "channel");

-- AddForeignKey
ALTER TABLE "web_traffic_daily" ADD CONSTRAINT "web_traffic_daily_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
