// Reads GoKwik's payment reports into a brand: payments, what each cost and when it was paid out, the payouts, and refunds. Check-only unless --yes.
//
//   npm run import-gokwik-payments -- --brand "Luxor parker" --transactions <file> --settlements <file> --refunds <file> [--yes]
// Any of the three files may be left out. Reading the same file again changes nothing.
import { readFileSync } from "node:fs";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { applyGokwikPayments, parseRefunds, parseSettlements, parseTransactions } from "@/lib/payments/gokwik";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

async function main(): Promise<number> {
  const brandName = opt("brand");
  const [tf, sf, rf] = [opt("transactions"), opt("settlements"), opt("refunds")];
  if (!brandName || (!tf && !sf && !rf)) {
    console.error('Usage: npm run import-gokwik-payments -- --brand "<brand name>" [--transactions <file>] [--settlements <file>] [--refunds <file>] [--yes]');
    return 1;
  }
  const business = await db.business.findFirst({ where: { name: { equals: brandName, mode: "insensitive" } } });
  if (!business) {
    console.error(`No brand named "${brandName}".`);
    return 1;
  }
  const transactions = tf ? parseTransactions(readFileSync(tf, "utf8")) : undefined;
  const settlements = sf ? parseSettlements(readFileSync(sf, "utf8")) : undefined;
  const refunds = rf ? parseRefunds(readFileSync(rf, "utf8")) : undefined;
  if (transactions) console.log(`Transactions: ${transactions.rows.length} read, ${transactions.skipped} skipped; ${transactions.rows.filter((r) => r.status === "success").length} successful.`);
  if (settlements) {
    const p = settlements.rows.filter((r) => r.type.toLowerCase() === "payment");
    console.log(`Settlements: ${settlements.rows.length} lines (${p.length} payments), ${settlements.skipped} skipped; fees ${p.reduce((a, r) => a + r.fee, 0).toFixed(2)}, GST on fees ${p.reduce((a, r) => a + r.tax, 0).toFixed(2)}.`);
  }
  if (refunds) console.log(`Refunds: ${refunds.rows.length} read, ${refunds.skipped} skipped.`);
  if (!args.includes("--yes")) {
    console.log("Check only: nothing was changed. Add --yes to apply it.");
    return 0;
  }
  const r = await applyGokwikPayments(db, business.id, { transactions: transactions?.rows, settlements: settlements?.rows, refunds: refunds?.rows });
  console.log(`Saved for ${business.name}: ${r.transactions} payments from the transaction report, ${r.settledPayments} payments with fee and payout (${r.createdFromSettlement} known only from settlements), ${r.payouts} payouts, ${r.refunds} refunds.`);
  const owner = await db.user.findFirst({ where: { isActive: true, memberships: { some: { businessId: business.id, isActive: true } } }, orderBy: { createdAt: "asc" }, select: { id: true } });
  await recordAudit(db, { userId: owner?.id ?? null, businessId: business.id, action: "gokwik.payments_read", entity: "payments", entityId: "gokwik", after: { ...r } });
  return 0;
}

void main().then(async (code) => {
  await db.$disconnect();
  process.exit(code);
});
