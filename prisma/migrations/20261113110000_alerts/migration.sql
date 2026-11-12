-- Alerts: what a crossed threshold needs to be shown and closed honestly. An alert keeps the figures it was raised from
-- (`details`) and, once closed, why (`resolved_reason`). The alerts table was unused before this, so nothing needs backfilling.

-- AlterTable
ALTER TABLE "alerts" ADD COLUMN     "details" JSONB,
ADD COLUMN     "resolved_reason" TEXT;

-- At most one open alert for each rule and thing it is about, however many checks run at once (the service takes a
-- per-business lock first; this is the backstop). A rule that covers one thing has no entity_ref.
CREATE UNIQUE INDEX "alerts_one_open_per_rule_and_entity" ON "alerts" ("business_id", "type", (COALESCE("entity_ref", ''))) WHERE "resolved_at" IS NULL;

-- A threshold is a number, and each business has one per rule (already unique); the service checks the range per rule.
ALTER TABLE "business_rules" ADD CONSTRAINT "business_rules_value_not_negative" CHECK ("value" >= 0);
