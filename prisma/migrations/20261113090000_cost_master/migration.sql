-- Cost Master: what each cost rule and expense needs to be managed by hand. Rules get a note, a created-at time and the
-- import that made them (a product-costs file), so an import can be rolled back; expenses can repeat monthly (rent,
-- salaries), end on a date, and carry a note. Both tables were unused before this, so nothing needs backfilling.

-- CreateEnum
CREATE TYPE "ExpenseRecurrence" AS ENUM ('once', 'monthly');

-- AlterTable
ALTER TABLE "cost_rules" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "created_by_import_id" TEXT,
ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "end_date" DATE,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "recurrence" "ExpenseRecurrence" NOT NULL DEFAULT 'once';

-- A rule's value and dates make sense, whoever wrote the row (the service checks first; this is the backstop).
ALTER TABLE "cost_rules" ADD CONSTRAINT "cost_rules_value_not_negative" CHECK ("value" >= 0);
ALTER TABLE "cost_rules" ADD CONSTRAINT "cost_rules_dates_in_order" CHECK ("effective_to" IS NULL OR "effective_to" >= "effective_from");
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_amount_not_negative" CHECK ("amount" >= 0);
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_dates_in_order" CHECK ("end_date" IS NULL OR "end_date" >= "date");
