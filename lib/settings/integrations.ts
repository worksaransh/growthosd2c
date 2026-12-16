// What is connected to what, as it really is: every source is a manual file import, so this says which files have come in, which reports the
// app can read and which it can only store, and when the last one arrived. Nothing here connects to anything or holds a credential.
import type { DataSourceType } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { SOURCES, type SourceInfo } from "@/lib/imports/catalog";
import { listDefinitions } from "@/lib/imports/registry";

export type SourceStatus = {
  source: SourceInfo;
  /** Completed imports, and the reports they were of. */
  imports: number;
  reports: string[];
  /** Reports the app reads and loads into its screens, and the ones it can only store. */
  readable: string[];
  storedOnly: string[];
  last: { fileName: string; at: Date; rows: number; by: string; range: { from: string; to: string } | null } | null;
};

const day = (value: Date) => value.toISOString().slice(0, 10);

export async function integrationStatus(businessId: string): Promise<SourceStatus[]> {
  const definitions = listDefinitions();
  const rows = await Promise.all(
    SOURCES.filter((source) => source.key !== "custom").map(async (source) => {
      const where = { businessId, status: "complete" as const, dataSource: { type: source.key as DataSourceType } };
      const [count, reports, last] = await Promise.all([
        db.import.count({ where }),
        db.import.findMany({ where, distinct: ["reportType"], select: { reportType: true } }),
        db.import.findFirst({ where, orderBy: { finishedAt: "desc" }, include: { uploadedBy: { select: { email: true } } } }),
      ]);
      const label = (key: string) => source.reportTypes.find((type) => type.key === key)?.label ?? key;
      const loadable = new Set(definitions.filter((definition) => definition.source === source.key && definition.normalize).map((definition) => definition.reportType));
      return {
        source,
        imports: count,
        reports: reports.map((entry) => label(entry.reportType)),
        readable: source.reportTypes.filter((type) => loadable.has(type.key)).map((type) => type.label),
        storedOnly: source.reportTypes.filter((type) => !loadable.has(type.key)).map((type) => type.label),
        last: last
          ? {
              fileName: last.fileName,
              at: last.finishedAt ?? last.createdAt,
              rows: last.rowCount,
              by: last.uploadedBy.email,
              range: last.dateRangeStart && last.dateRangeEnd ? { from: day(last.dateRangeStart), to: day(last.dateRangeEnd) } : null,
            }
          : null,
      } satisfies SourceStatus;
    }),
  );
  return rows;
}
