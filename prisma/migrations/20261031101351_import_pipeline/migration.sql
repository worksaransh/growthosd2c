-- AlterEnum
BEGIN;
CREATE TYPE "ImportStatus_new" AS ENUM ('uploaded', 'queued_validation', 'validating', 'ready', 'queued_import', 'importing', 'complete', 'failed', 'cancelled', 'rolled_back');
ALTER TABLE "public"."imports" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "imports" ALTER COLUMN "status" TYPE "ImportStatus_new" USING ("status"::text::"ImportStatus_new");
ALTER TYPE "ImportStatus" RENAME TO "ImportStatus_old";
ALTER TYPE "ImportStatus_new" RENAME TO "ImportStatus";
DROP TYPE "public"."ImportStatus_old";
ALTER TABLE "imports" ALTER COLUMN "status" SET DEFAULT 'uploaded';
COMMIT;

-- DropIndex
DROP INDEX "import_mappings_data_source_id_report_type_idx";

-- AlterTable
ALTER TABLE "import_mappings" ADD COLUMN     "header_fingerprint" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "imports" ADD COLUMN     "column_map" JSONB,
ADD COLUMN     "error_message" TEXT,
ADD COLUMN     "finished_at" TIMESTAMP(3),
ADD COLUMN     "options" JSONB,
ADD COLUMN     "preview" JSONB,
ADD COLUMN     "progress" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stage" TEXT,
ADD COLUMN     "started_at" TIMESTAMP(3),
ADD COLUMN     "summary" JSONB,
ALTER COLUMN "status" SET DEFAULT 'uploaded';

-- CreateIndex
CREATE UNIQUE INDEX "data_sources_business_id_type_display_name_key" ON "data_sources"("business_id", "type", "display_name");

-- CreateIndex
CREATE INDEX "import_mappings_data_source_id_report_type_header_fingerpri_idx" ON "import_mappings"("data_source_id", "report_type", "header_fingerprint");

-- CreateIndex
CREATE UNIQUE INDEX "import_mappings_data_source_id_report_type_header_fingerpri_key" ON "import_mappings"("data_source_id", "report_type", "header_fingerprint", "version");

-- CreateIndex
CREATE INDEX "imports_business_id_created_at_idx" ON "imports"("business_id", "created_at");

-- CreateIndex
CREATE INDEX "raw_records_import_id_status_idx" ON "raw_records"("import_id", "status");
