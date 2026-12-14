-- Salted fingerprints of a cart buyer's phone and email, so carts can be matched to orders and to each other without keeping the contact details.
ALTER TABLE "abandoned_carts" ADD COLUMN "phone_key" TEXT;
ALTER TABLE "abandoned_carts" ADD COLUMN "email_key" TEXT;
CREATE INDEX "abandoned_carts_business_id_phone_key_idx" ON "abandoned_carts"("business_id", "phone_key");
CREATE INDEX "abandoned_carts_business_id_email_key_idx" ON "abandoned_carts"("business_id", "email_key");
