// Helpers for the database-backed tests: a throwaway business, and a way to push a file through the real import
// pipeline (upload, preview, validate, confirm, load) without a browser or a running worker.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import { assertTestDatabase } from "./test-database";
import { runImport, runValidation } from "@/lib/imports/jobs";
import { buildPreview } from "@/lib/imports/preview";
import { businessTimeZone, completeUpload, confirmImport, requestValidation, rollbackImport, startImport } from "@/lib/imports/service";
import type { ImportSummary, ImportStrategy } from "@/lib/imports/types";
import { resolveStoredPath, storedPathFor } from "@/lib/imports/storage";

// Whatever happens, these tests must not run against the development database (its worker would grab their imports).
assertTestDatabase(process.env.DATABASE_URL);

const uploads = mkdtempSync(path.join(tmpdir(), "d2c-db-test-"));
process.env.UPLOAD_DIR = uploads;

export type Tenant = { businessId: string; userId: string; dispose: () => Promise<void> };

/** A business and one user of their own, so tests never touch real data. */
export async function createTenant(label: string): Promise<Tenant> {
  const business = await db.business.create({ data: { name: `TEST ${label}` } });
  const user = await db.user.create({
    data: {
      businessId: business.id,
      email: `test-${label}-${Date.now()}@d2c.local`,
      passwordHash: "x",
      isActive: true,
      memberships: { create: { businessId: business.id } },
    },
  });

  return {
    businessId: business.id,
    userId: user.id,
    async dispose() {
      const businessId = business.id;
      // Everything done in the brand, and everything its own accounts did anywhere (an account can't go while its log rows point at it).
      await db.auditLog.deleteMany({ where: { OR: [{ businessId }, { user: { businessId } }] } });
      await db.metricCheck.deleteMany({ where: { businessId } }); // it points at the account that recorded it
      await db.monthlyCost.deleteMany({ where: { businessId } }); // it points at the account that typed it in
      await db.monthlyPlan.deleteMany({ where: { businessId } });
      await db.connection.deleteMany({ where: { businessId } }); // its reads go with it; it points at the account that saved it
      await db.alert.deleteMany({ where: { businessId } });
      await db.stockLevel.deleteMany({ where: { businessId } });
      await db.businessRule.deleteMany({ where: { businessId } });
      await db.import.deleteMany({ where: { businessId } }); // files, raw rows and ledger entries go with them
      await db.adMetric.deleteMany({ where: { campaign: { channel: { businessId } } } });
      await db.ad.deleteMany({ where: { adSet: { campaign: { channel: { businessId } } } } });
      await db.adSet.deleteMany({ where: { campaign: { channel: { businessId } } } });
      await db.campaign.deleteMany({ where: { channel: { businessId } } });
      await db.marketingChannel.deleteMany({ where: { businessId } });
      await db.shipment.deleteMany({ where: { businessId } });
      await db.transaction.deleteMany({ where: { businessId } });
      await db.paymentRefund.deleteMany({ where: { businessId } });
      await db.paymentSettlement.deleteMany({ where: { businessId } });
      await db.costRule.deleteMany({ where: { businessId } });
      await db.expense.deleteMany({ where: { businessId } });
      await db.importMapping.deleteMany({ where: { dataSource: { businessId } } });
      await db.dataSource.deleteMany({ where: { businessId } });
      await db.order.deleteMany({ where: { businessId } });
      await db.customer.deleteMany({ where: { businessId } });
      await db.user.deleteMany({ where: { businessId } });
      await db.business.delete({ where: { id: businessId } });
      rmSync(path.join(uploads, businessId), { recursive: true, force: true });
    },
  };
}

export type PipelineResult = { importId: string; summary: ImportSummary };

/** Uploads `content` as a file, checks it, and loads it, exactly as the app and its worker do. */
export async function importFile(
  tenant: Tenant,
  file: {
    source: string;
    reportType: string;
    fileName: string;
    content: string;
    strategy?: ImportStrategy;
    /** Stop at the review screen, as a person looking at a file that can't be imported would: for checking what validation says. */
    validateOnly?: boolean;
  },
): Promise<PipelineResult> {
  const kind = "csv" as const;
  const row = await startImport({
    businessId: tenant.businessId,
    userId: tenant.userId,
    source: file.source,
    reportType: file.reportType,
    fileName: file.fileName,
    fileSize: Buffer.byteLength(file.content),
  });

  const storagePath = storedPathFor(tenant.businessId, row.id, kind);
  const absolute = resolveStoredPath(storagePath);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, file.content);

  const preview = await buildPreview({ path: absolute, ext: kind }, { timeZone: await businessTimeZone(tenant.businessId) });
  await completeUpload(tenant.businessId, row.id, {
    storagePath,
    checksum: createHash("sha256").update(file.content).digest("hex"),
    size: Buffer.byteLength(file.content),
    preview,
  });

  await requestValidation(tenant.businessId, row.id, tenant.userId);
  await runValidation(row.id);
  if (file.validateOnly) {
    const reviewed = await db.import.findUniqueOrThrow({ where: { id: row.id } });
    if (reviewed.status !== "ready") throw new Error(`Validation ended as ${reviewed.status}: ${reviewed.errorMessage}`);
    return { importId: row.id, summary: reviewed.summary as unknown as ImportSummary };
  }
  await confirmImport(tenant.businessId, row.id, tenant.userId, { strategy: file.strategy ?? "update_existing", saveMapping: false });
  await runImport(row.id);

  const done = await db.import.findUniqueOrThrow({ where: { id: row.id } });
  if (done.status !== "complete") throw new Error(`Import ended as ${done.status}: ${done.errorMessage}`);
  return { importId: row.id, summary: done.summary as unknown as ImportSummary };
}

export const rollback = (tenant: Tenant, importId: string) => rollbackImport(tenant.businessId, importId, tenant.userId);
