// Reads a Google Analytics "Traffic acquisition" report downloaded as CSV (channel group by Date) into a brand's website traffic. Check-only unless --yes.
// Sessions, engaged sessions and revenue are read. Users and purchases are read only if the file has "Total users" / "Ecommerce purchases" columns; otherwise they stay 0
// and the Traffic screen shows them as not available. Rows for the days in the file replace what was saved for those days, so re-reading is safe.
//
//   npm run import-ga4-traffic -- --brand "LUXOR CRAYOLA" --file "C:\path\Traffic_acquisition....csv" [--yes]
import { readFileSync } from "node:fs";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { readGa4Csv } from "@/lib/traffic/ga4-file";
import { saveTraffic } from "@/lib/traffic/store";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

async function main(): Promise<number> {
  const [brandName, file] = [opt("brand"), opt("file")];
  if (!brandName || !file) {
    console.error('Usage: npm run import-ga4-traffic -- --brand "<brand name>" --file <report .csv> [--yes]');
    return 1;
  }
  const business = await db.business.findFirst({ where: { name: { equals: brandName, mode: "insensitive" } } });
  if (!business) {
    console.error(`No brand named "${brandName}".`);
    return 1;
  }
  const records = readGa4Csv(readFileSync(file, "utf8"));
  const days = [...new Set(records.map((r) => r.day))].sort();
  const sessions = records.reduce((a, r) => a + r.sessions, 0);
  const revenue = records.reduce((a, r) => a + r.revenue, 0);
  console.log(`Read ${records.length} day-and-channel rows, ${days[0]} to ${days[days.length - 1]}: ${sessions} sessions, revenue ${revenue.toFixed(2)}.`);
  if (!args.includes("--yes")) {
    console.log("Check only: nothing was changed. Add --yes to apply it.");
    return 0;
  }
  const n = await saveTraffic(db, business.id, records);
  console.log(`Saved ${n} rows for ${business.name}.`);
  const owner = await db.user.findFirst({ where: { isActive: true, memberships: { some: { businessId: business.id, isActive: true } } }, orderBy: { createdAt: "asc" }, select: { id: true } });
  await recordAudit(db, { userId: owner?.id ?? null, businessId: business.id, action: "ga4.file_read", entity: "web_traffic_daily", entityId: "ga4", after: { rows: n, from: days[0], to: days[days.length - 1] } });
  return 0;
}

void main().then(async (code) => {
  await db.$disconnect();
  process.exit(code);
});
