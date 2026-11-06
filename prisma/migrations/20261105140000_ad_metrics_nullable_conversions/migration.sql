-- Conversions and their value are what an ad platform reports, and a file may not report them at all: that is "not
-- known", not zero. Google also reports fractional conversions (data-driven attribution), so conversions are decimal.
-- AlterTable
ALTER TABLE "ad_metrics" ALTER COLUMN "conversions" DROP NOT NULL,
ALTER COLUMN "conversions" DROP DEFAULT,
ALTER COLUMN "conversions" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "conversion_value" DROP NOT NULL,
ALTER COLUMN "conversion_value" DROP DEFAULT;
