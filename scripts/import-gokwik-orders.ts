// Reads a GoKwik order report into a brand: each order's source (from the campaign link's utm tags) and its parcel's AWB. Check-only unless --yes.
//
//   npm run import-gokwik-orders -- --brand "Luxor parker" --file "C:\path\order-report.csv"          (shows what would change; changes nothing)
//   npm run import-gokwik-orders -- --brand "Luxor parker" --file "C:\path\order-report.csv" --yes    (applies it)
import { readFileSync } from "node:fs";
import { applyGokwikOrders, parseGokwikOrders } from "@/lib/attribution/gokwik";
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
    console.error('Usage: npm run import-gokwik-orders -- --brand "<brand name>" --file <order report .csv> [--yes]');
    return 1;
  }
  const business = await db.business.findFirst({ where: { name: { equals: brandName, mode: "insensitive" } } });
  if (!business) {
    console.error(`No brand named "${brandName}".`);
    return 1;
  }
  const { orders, skipped } = parseGokwikOrders(readFileSync(file, "utf8"));
  const withSource = orders.filter((o) => o.utmSource || o.utmMedium).length;
  const withAwb = orders.filter((o) => o.awb).length;
  console.log(`Read ${orders.length} orders from the report (${skipped} lines skipped): ${withSource} with a source, ${withAwb} with an AWB.`);
  if (!args.includes("--yes")) {
    console.log("Check only: nothing was changed. Add --yes to apply it.");
    return 0;
  }
  const r = await applyGokwikOrders(db, business.id, orders);
  console.log(`Matched ${r.matchedOrders} of ${r.read} to orders already in ${business.name} (${r.notFound} not found).`);
  console.log(`Sources saved for ${r.attributed} orders; tracking numbers added to ${r.trackingAdded}; ${r.linkedParcels} parcel links added or changed.`);
  const owner = await db.user.findFirst({ where: { isActive: true, memberships: { some: { businessId: business.id, isActive: true } } }, orderBy: { createdAt: "asc" }, select: { id: true } });
  await recordAudit(db, { userId: owner?.id ?? null, businessId: business.id, action: "gokwik.orders_read", entity: "attribution", entityId: "gokwik", after: { orders: r.read, matched: r.matchedOrders, attributed: r.attributed, trackingAdded: r.trackingAdded } });
  return 0;
}

void main().then(async (code) => {
  await db.$disconnect();
  process.exit(code);
});
