// npm run privacy -- export <brand-id> <email-or-phone>
// npm run privacy -- erase  <brand-id> <email-or-phone>
import { db } from "@/lib/db";
import { eraseCustomer, exportCustomerData } from "@/lib/privacy/customer";

const [cmd, businessId, who] = process.argv.slice(2);
if (!["export", "erase"].includes(cmd) || !businessId || !who) {
  console.error("Usage: npm run privacy -- export|erase <brand-id> <email-or-phone>");
  process.exit(1);
}
const result = cmd === "export" ? await exportCustomerData(db, businessId, who) : await eraseCustomer(db, businessId, who, null);
console.log(JSON.stringify(result, null, 2));
await db.$disconnect();
