-- Brands: one sign-in, several brands. A person can belong to several businesses (memberships), hold different roles in each, and a brand's custom
-- roles and activity are its own. Everything is backfilled so that, on the day this runs, every account belongs to exactly the business it
-- belonged to before and holds exactly the roles it held.

-- ── Memberships ────────────────────────────────────────────────────────────────────────────────

CREATE TABLE "memberships" (
    "user_id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("user_id", "business_id")
);

CREATE INDEX "memberships_business_id_idx" ON "memberships"("business_id");

ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every existing account belongs to the business it was made in, switched on or off as the account is.
INSERT INTO "memberships" ("user_id", "business_id", "is_active", "created_at")
SELECT "id", "business_id", "is_active", "created_at" FROM "users";

-- ── Roles are held per brand ───────────────────────────────────────────────────────────────────

ALTER TABLE "user_roles" ADD COLUMN "business_id" TEXT;
UPDATE "user_roles" SET "business_id" = (SELECT "users"."business_id" FROM "users" WHERE "users"."id" = "user_roles"."user_id");
ALTER TABLE "user_roles" ALTER COLUMN "business_id" SET NOT NULL;
ALTER TABLE "user_roles" DROP CONSTRAINT "user_roles_pkey";
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id", "business_id", "role_id");
CREATE INDEX "user_roles_business_id_idx" ON "user_roles"("business_id");
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Custom roles belong to one brand; the seven built-in roles stay shared ─────────────────────

ALTER TABLE "roles" ADD COLUMN "business_id" TEXT;

-- A custom role (any name that isn't one of the seven built-in ones) goes to the brand whose accounts hold it, or, if nobody holds it, the
-- oldest brand: until now there was only ever one brand's worth of people to have made it.
UPDATE "roles" SET "business_id" = COALESCE(
  (SELECT "user_roles"."business_id" FROM "user_roles" WHERE "user_roles"."role_id" = "roles"."id" LIMIT 1),
  (SELECT "id" FROM "businesses" ORDER BY "created_at" LIMIT 1)
)
WHERE "name" NOT IN ('Owner', 'Admin', 'Marketing', 'Operations', 'Warehouse', 'Finance', 'Analyst');

DROP INDEX "roles_name_key";
CREATE UNIQUE INDEX "roles_business_id_name_key" ON "roles"("business_id", "name");
-- A built-in role has no brand, and a database treats empty values as all different, so its name is kept unique here instead.
CREATE UNIQUE INDEX "roles_built_in_name_key" ON "roles"("name") WHERE "business_id" IS NULL;
ALTER TABLE "roles" ADD CONSTRAINT "roles_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── The activity log records the brand an action was taken in ──────────────────────────────────

ALTER TABLE "audit_log" ADD COLUMN "business_id" TEXT;

-- What a person did so far was done in the brand they belonged to.
UPDATE "audit_log" SET "business_id" = (SELECT "users"."business_id" FROM "users" WHERE "users"."id" = "audit_log"."user_id") WHERE "user_id" IS NOT NULL;
-- An import's own events (started by the system, with nobody recorded) belong to the import's brand.
UPDATE "audit_log" SET "business_id" = (SELECT "imports"."business_id" FROM "imports" WHERE "imports"."id" = "audit_log"."entity_id")
WHERE "business_id" IS NULL AND "entity" = 'import';

CREATE INDEX "audit_log_business_id_created_at_idx" ON "audit_log"("business_id", "created_at");
