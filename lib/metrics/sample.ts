import { db } from "@/lib/db";

/** Files whose name starts with SAMPLE are made-up data (see lib/samples): screens and exports say so while any are loaded. */
export const isSampleFile = (fileName: string): boolean => /^sample[-_ ]/i.test(fileName);

/** How many completed imports are sample data, so the app can label what it shows. */
export async function sampleImportCount(businessId: string): Promise<number> {
  return db.import.count({ where: { businessId, status: "complete", fileName: { startsWith: "SAMPLE", mode: "insensitive" } } });
}
