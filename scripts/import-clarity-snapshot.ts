// Saves a 30-day summary read from Clarity's own dashboard (the numbers it shows for a project) as one labelled snapshot for a brand. It is kept apart from the
// daily reads the Clarity connection makes, so it never mixes into a day-by-day chart. Replaces the brand's earlier snapshot for the same day.
//
//   npm run import-clarity-snapshot -- --file uploads/clarity-brand-a-30d.json [--yes]
import { readFileSync } from "node:fs";
import { db } from "@/lib/db";

const args = process.argv.slice(2);
const at = args.indexOf("--file");
const file = at >= 0 ? args[at + 1] : undefined;

async function main(): Promise<number> {
  if (!file) {
    console.error("Usage: npm run import-clarity-snapshot -- --file <snapshot .json> [--yes]");
    return 1;
  }
  const snap = JSON.parse(readFileSync(file, "utf8")) as { brand: string; day: string; sessions: number };
  const business = await db.business.findFirst({ where: { name: { equals: snap.brand, mode: "insensitive" } } });
  if (!business || !/^\d{4}-\d{2}-\d{2}$/.test(snap.day)) {
    console.error(`No brand named "${snap.brand}", or the day is not YYYY-MM-DD.`);
    return 1;
  }
  console.log(`Snapshot for ${business.name}, ${snap.day}: ${snap.sessions} sessions.`);
  if (!args.includes("--yes")) {
    console.log("Check only: nothing was changed. Add --yes to apply it.");
    return 0;
  }
  const day = new Date(`${snap.day}T00:00:00Z`);
  await db.$transaction([
    db.clarityInsight.deleteMany({ where: { businessId: business.id, day, breakdown: "snapshot_30d" } }),
    db.clarityInsight.create({ data: { businessId: business.id, day, breakdown: "snapshot_30d", metric: "Summary", dimension: "", data: snap } }),
  ]);
  console.log("Saved.");
  return 0;
}

void main().then(async (code) => {
  await db.$disconnect();
  process.exit(code);
});
