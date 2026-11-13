// The import ledger: what each import did to the data model, kept so it can be undone exactly. A record an import
// created is removed on rollback; a record it changed is put back from the before-image saved here. An importer
// writes to the ledger in the same transaction as the change, so the two can never disagree.
import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

/** The models importers write to, by the lowerCamelCase name of their Prisma delegate. */
export type LedgerEntity =
  | "customer"
  | "order"
  | "product"
  | "variant"
  | "campaign"
  | "adSet"
  | "ad"
  | "adMetric"
  | "marketingChannel"
  | "warehouse"
  | "shipment"
  | "transaction"
  | "paymentRefund"
  | "paymentSettlement"
  | "inventory"
  | "stockLevel"
  | "costRule";

export type Effect = { entityId: string; action: "created" | "updated"; before: unknown };

/** A row as plain JSON (Decimals as strings, dates as ISO text), which Prisma accepts back when the row is restored. */
export function snapshot<T>(row: T): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(row)) as Prisma.InputJsonValue;
}

export class Ledger {
  constructor(
    private readonly tx: Tx,
    readonly importId: string,
  ) {}

  /** These rows were created by this import. */
  async created(entity: LedgerEntity, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.tx.importEffect.createMany({
      data: ids.map((entityId) => ({ importId: this.importId, entity, entityId, action: "created" as const })),
      skipDuplicates: true,
    });
  }

  /**
   * These rows were changed by this import; `before` is how each looked. Only the first image per row is kept,
   * so running a chunk again after a crash can't replace the original with an already-changed copy.
   */
  async updated(entity: LedgerEntity, rows: readonly { id: string; before: Prisma.InputJsonValue }[]): Promise<void> {
    if (rows.length === 0) return;
    await this.tx.importEffect.createMany({
      data: rows.map((row) => ({ importId: this.importId, entity, entityId: row.id, action: "updated" as const, before: row.before })),
      skipDuplicates: true,
    });
  }
}

export async function effectsOf(tx: Tx, importId: string, entity: LedgerEntity): Promise<Effect[]> {
  const rows = await tx.importEffect.findMany({ where: { importId, entity }, select: { entityId: true, action: true, before: true }, orderBy: { createdAt: "asc" } });
  return rows.map((row) => ({ entityId: row.entityId, action: row.action, before: row.before }));
}

export async function clearEffects(tx: Tx, importId: string): Promise<void> {
  await tx.importEffect.deleteMany({ where: { importId } });
}

/** Splits a long list for `IN (...)` style queries, which Postgres limits in practice. */
export function chunk<T>(items: readonly T[], size = 5000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
