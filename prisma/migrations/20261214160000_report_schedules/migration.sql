-- Reports the app emails by itself.
CREATE TABLE "report_schedules" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "report_id" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "send_hour" INTEGER NOT NULL,
    "recipients" TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_slot" TEXT,
    "last_sent_at" TIMESTAMP(3),
    "last_status" TEXT,
    "last_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "report_schedules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "report_schedules_business_id_idx" ON "report_schedules"("business_id");
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "report_schedules" ADD CONSTRAINT "report_schedules_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
