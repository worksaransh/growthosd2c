-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "last_login_at" TIMESTAMP(3),
ADD COLUMN     "must_change_password" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "session_version" INTEGER NOT NULL DEFAULT 0;

-- Roles now decide what each account can see, so the business must never be left without an Owner.
-- If nobody holds the Owner role (it was only ever a label before), give it to the earliest account.
-- A no-op whenever an Owner already exists.
INSERT INTO "user_roles" ("user_id", "role_id")
SELECT first_user."id", owner_role."id"
FROM (SELECT "id" FROM "users" ORDER BY "created_at" ASC LIMIT 1) AS first_user
CROSS JOIN (SELECT "id" FROM "roles" WHERE "name" = 'Owner') AS owner_role
WHERE NOT EXISTS (
  SELECT 1
  FROM "user_roles" ur
  JOIN "roles" r ON r."id" = ur."role_id"
  WHERE r."name" = 'Owner'
);
