-- Calls the sales team made to confirm cash-on-delivery orders before they ship.
CREATE TABLE "order_calls" (
    "id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "user_id" TEXT,
    "outcome" TEXT NOT NULL,
    "note" TEXT,
    "follow_up_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_calls_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "order_calls_business_id_order_id_created_at_idx" ON "order_calls"("business_id", "order_id", "created_at");
ALTER TABLE "order_calls" ADD CONSTRAINT "order_calls_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_calls" ADD CONSTRAINT "order_calls_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_calls" ADD CONSTRAINT "order_calls_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
