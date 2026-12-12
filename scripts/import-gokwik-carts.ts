// Reads GoKwik's abandoned-cart report into a brand. Check-only unless --yes. Nothing personal is kept.
//
//   npm run import-gokwik-carts -- --brand "LUXOR CRAYOLA" --file "C:\path\abandonedCartReport.csv" [--yes]
import { readFileSync } from "node:fs";
import { parseAbandonedCarts, saveAbandonedCarts } from "@/lib/abandoned/gokwik";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

async function main(): Promise<number> {
  const [brandName, file] = [opt("brand"), opt("file")];
  if (!brandName || !file) {
    console.error('Usage: npm run import-gokwik-carts -- --brand "<brand name>" --file <abandoned cart report .csv> [--yes]');
    return 1;
  }
  const business = await db.business.findFirst({ where: { name: { equals: brandName, mode: "insensitive" } } });
  if (!business) {
    console.error(`No brand named "${brandName}".`);
    return 1;
  }
  const { rows, skipped } = parseAbandonedCarts(readFileSync(file, "utf8"));
  const value = rows.reduce((a, r) => a + r.amount, 0);
  console.log(`Read ${rows.length} abandoned carts (${skipped} skipped), worth ${value.toFixed(2)} in all.`);
  if (!args.includes("--yes")) {
    console.log("Check only: nothing was changed. Add --yes to apply it.");
    return 0;
  }
  const r = await saveAbandonedCarts(db, business.id, rows);
  console.log(`Saved for ${business.name}: ${r.created} new, ${r.updated} refreshed.`);
  const owner = await db.user.findFirst({ where: { isActive: true, memberships: { some: { businessId: business.id, isActive: true } } }, orderBy: { createdAt: "asc" }, select: { id: true } });
  await recordAudit(db, { userId: owner?.id ?? null, businessId: business.id, action: "gokwik.carts_read", entity: "abandoned_carts", entityId: "gokwik", after: { carts: rows.length, created: r.created, updated: r.updated } });
  return 0;
}

void main().then(async (code) => {
  await db.$disconnect();
  process.exit(code);
});
