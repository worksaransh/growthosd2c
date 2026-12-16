// Idempotent seed: safe to re-run. Never overwrites an existing user's password.
//
// First-time admin credentials come from the environment (used only by this script):
//   SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD=... npm run db:seed
import "dotenv/config";
import bcrypt from "bcryptjs";
import { db } from "../lib/db";

const ROLES = ["Owner", "Admin", "Marketing", "Operations", "Warehouse", "Finance", "Sales", "Analyst"];

const DATA_SOURCES = [
  { type: "shopify", displayName: "Shopify" },
  { type: "meta_ads", displayName: "Meta Ads" },
  { type: "google_ads", displayName: "Google Ads" },
  { type: "prozo", displayName: "Prozo (shipping & warehouse)" },
  { type: "payu", displayName: "PayU" },
] as const;

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to seed the first admin user.");
  }

  const business =
    (await db.business.findFirst()) ??
    (await db.business.create({
      data: { name: "Your Company", currency: "INR", timezone: "Asia/Kolkata", financialYearStart: 4 },
    }));

  // The built-in roles have no brand: every brand shares them.
  for (const name of ROLES) {
    if (!(await db.role.findFirst({ where: { name, businessId: null } }))) await db.role.create({ data: { name } });
  }

  const ownerRole = await db.role.findFirstOrThrow({ where: { name: "Owner", businessId: null } });
  const user = await db.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      passwordHash: await bcrypt.hash(password, 12),
      businessId: business.id,
      memberships: { create: { businessId: business.id } },
      roles: { create: { roleId: ownerRole.id, businessId: business.id } },
    },
  });

  for (const source of DATA_SOURCES) {
    const existing = await db.dataSource.findFirst({
      where: { businessId: business.id, type: source.type },
    });
    if (!existing) {
      await db.dataSource.create({ data: { businessId: business.id, ...source } });
    }
  }

  console.log(`Seeded business "${business.name}", ${ROLES.length} roles, admin ${user.email}, ${DATA_SOURCES.length} data sources.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
