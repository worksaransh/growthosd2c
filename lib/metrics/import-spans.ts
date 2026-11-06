// The days that completed imports say they covered. Used to see gaps between files, which the data itself can't show (a
// day with no orders and a day nobody imported look the same in the orders table).
import { Prisma, type DataSourceType } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Span } from "./coverage";

/**
 * The date range of every completed import from these sources (and, optionally, these report types), or null when any of
 * them has no date range of its own: then the files' extent is unknown and no gap can be claimed.
 */
export async function importedSpans(businessId: string, sources: readonly DataSourceType[], reportTypes?: readonly string[]): Promise<Span[] | null> {
  const rows = await db.$queryRaw<{ from: string | null; to: string | null }[]>(Prisma.sql`
    SELECT to_char(i.date_range_start, 'YYYY-MM-DD') AS "from", to_char(i.date_range_end, 'YYYY-MM-DD') AS "to"
    FROM imports i JOIN data_sources ds ON ds.id = i.data_source_id
    WHERE i.business_id = ${businessId} AND i.status = 'complete'
      AND ds.type::text IN (${Prisma.join(sources as DataSourceType[])})
      ${reportTypes ? Prisma.sql`AND i.report_type IN (${Prisma.join(reportTypes as string[])})` : Prisma.empty}`);
  if (rows.some((row) => !row.from || !row.to)) return null;
  return rows.map((row) => ({ from: row.from as string, to: row.to as string }));
}
