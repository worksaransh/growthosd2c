-- A brand can have several webhook addresses, each with a name, for the same or different platforms.
ALTER TABLE "webhook_endpoints" ADD COLUMN "name" TEXT NOT NULL DEFAULT '';
DROP INDEX "webhook_endpoints_business_id_source_key";
CREATE INDEX "webhook_endpoints_business_id_source_idx" ON "webhook_endpoints"("business_id", "source");
