// Changing costs: product costs, cost rules and expenses. Every change checks that the person may make it, is validated again
// here whatever the form did, runs in one transaction that holds a per-business lock (two people editing the same cost at
// once can't leave overlapping periods), and is written to the audit log with the old and the new amount in words.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { getBusiness } from "@/lib/business";
import { formatDate, todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { formatInrPrecise } from "@/lib/format";
import { planSetFrom, ruleOn, seriesKeyOf, type StoredRule } from "./series";
import { COST_BASELINE, costType, describeAmount, type CostTypeKey } from "./types";
import { checkExpenseInput, checkRuleInput, type CleanRule, type ExpenseInput, type RuleInput } from "./validate";

type Db = PrismaClient | Prisma.TransactionClient;

export type CostActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;

function assertCanManage(actor: CostActor): void {
  if (!actor.permissions.includes("manage.costs")) throw new AccessError(403, "Your role can't change costs. Ask an Owner, an Admin or someone in Finance.");
}

/** Held until the transaction ends: cost edits for one business run one at a time. */
async function lockCostChanges(tx: Prisma.TransactionClient, businessId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`costs:${businessId}`}, 0))`;
}

const day = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

type RuleRecord = Prisma.CostRuleGetPayload<Record<string, never>>;

const toStored = (row: RuleRecord): StoredRule => ({
  id: row.id,
  costType: row.costType as CostTypeKey,
  scope: row.scope,
  scopeRef: row.scopeRef,
  amountType: row.amountType,
  value: Number(row.value),
  effectiveFrom: day(row.effectiveFrom),
  effectiveTo: row.effectiveTo ? day(row.effectiveTo) : null,
});

/** What a cost is, in words for the audit trail: "the product cost of PEN-1" or "packaging for everything". */
function subjectOf(rule: Pick<CleanRule, "costType" | "scope" | "scopeRef">): string {
  const noun = costType(rule.costType)?.short ?? rule.costType;
  if (rule.scope === "sku") return `${noun} of ${rule.scopeRef}`;
  if (rule.scope === "channel") return `${noun} for the ${rule.scopeRef} channel`;
  return `${noun} for everything`;
}

const amountText = (rule: Pick<CleanRule, "costType" | "amountType" | "value">): string => describeAmount(rule);

/** All the rules of one series (same cost type, same SKU or channel), whatever case the name was typed in. */
async function loadSeries(client: Db, businessId: string, rule: Pick<CleanRule, "costType" | "scope" | "scopeRef">): Promise<RuleRecord[]> {
  return client.costRule.findMany({
    where: {
      businessId,
      costType: rule.costType,
      scope: rule.scope,
      scopeRef: rule.scopeRef === null ? null : { equals: rule.scopeRef, mode: "insensitive" },
    },
  });
}

export type SetCostResult = { changed: boolean };

/** Applies one "from this date, the cost is X" inside an open transaction. Returns what it did, for the audit entry. */
async function applyRule(tx: Prisma.TransactionClient, businessId: string, clean: CleanRule): Promise<{ changed: boolean; before: string | null }> {
  const records = await loadSeries(tx, businessId, clean);
  const series = records.map(toStored);
  const plan = planSetFrom(series, clean.effectiveFrom, { amountType: clean.amountType, value: clean.value });
  const before = ruleOn(series, clean.effectiveFrom);
  if (plan.updates.length === 0 && plan.create === null) return { changed: false, before: before ? amountText(before) : null };

  for (const update of plan.updates) {
    await tx.costRule.update({
      where: { id: update.id },
      data: {
        ...(update.data.amountType ? { amountType: update.data.amountType } : {}),
        ...(update.data.value !== undefined ? { value: update.data.value } : {}),
        ...(update.data.effectiveTo !== undefined ? { effectiveTo: update.data.effectiveTo ? asDate(update.data.effectiveTo) : null } : {}),
      },
    });
  }
  if (plan.create) {
    await tx.costRule.create({
      data: {
        businessId,
        costType: clean.costType,
        scope: clean.scope,
        // A series keeps the spelling it was first given.
        scopeRef: records[0]?.scopeRef ?? clean.scopeRef,
        amountType: plan.create.amountType,
        value: plan.create.value,
        effectiveFrom: asDate(plan.create.effectiveFrom),
        effectiveTo: plan.create.effectiveTo ? asDate(plan.create.effectiveTo) : null,
        note: clean.note,
      },
    });
  }
  return { changed: true, before: before ? amountText(before) : null };
}

async function today(businessId: string): Promise<string> {
  return todayInTimezone((await getBusiness(businessId)).timezone);
}

function refuse(message: string): never {
  throw new AccessError(400, message);
}

/** "From this date, this cost is this amount", for any cost type and scope. A change from a date never rewrites earlier days. */
export async function setCost(actor: CostActor, input: RuleInput): Promise<SetCostResult> {
  assertCanManage(actor);
  const checked = checkRuleInput(input, await today(actor.businessId));
  if (!checked.ok) refuse(checked.error);
  const clean = checked.value;

  return db.$transaction(async (tx) => {
    await lockCostChanges(tx, actor.businessId);
    const result = await applyRule(tx, actor.businessId, clean);
    if (result.changed) {
      await recordAudit(tx, {
        userId: actor.id,
        businessId: actor.businessId,
        action: "cost.set",
        entity: "cost_rule",
        entityId: `${clean.costType}:${clean.scope}:${clean.scopeRef ?? ""}`,
        before: { subject: subjectOf(clean), amountText: result.before },
        after: {
          subject: subjectOf(clean),
          amountText: amountText(clean),
          effectiveFrom: clean.effectiveFrom,
          from: clean.effectiveFrom === COST_BASELINE ? "the start" : formatDate(clean.effectiveFrom),
        },
      });
    }
    return { changed: result.changed };
  });
}

export type ProductCostInput = { sku: unknown; value: unknown; effectiveFrom: unknown };
export type BulkResult = { changed: number; unchanged: number };

const MAX_BULK = 500;

/** Product costs for several SKUs at once, all or nothing: one bad row stops the lot and says which row. */
export async function setProductCosts(actor: CostActor, rows: readonly ProductCostInput[]): Promise<BulkResult> {
  assertCanManage(actor);
  if (rows.length === 0) refuse("There is nothing to save.");
  if (rows.length > MAX_BULK) refuse(`Save at most ${MAX_BULK} costs at a time.`);
  const asOf = await today(actor.businessId);

  const cleaned: CleanRule[] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const checked = checkRuleInput({ costType: "cogs", scope: "sku", scopeRef: row.sku, amountType: "fixed", value: row.value, effectiveFrom: row.effectiveFrom }, asOf);
    if (!checked.ok) refuse(`${typeof row.sku === "string" && row.sku.trim() ? row.sku.trim() : `Row ${index + 1}`}: ${checked.error}`);
    const key = seriesKeyOf(checked.value);
    if (seen.has(key)) refuse(`${checked.value.scopeRef} appears twice.`);
    seen.add(key);
    cleaned.push(checked.value);
  });

  return db.$transaction(async (tx) => {
    await lockCostChanges(tx, actor.businessId);
    let changed = 0;
    const changes: { sku: string; before: string | null; after: string; from: string }[] = [];
    for (const clean of cleaned) {
      const result = await applyRule(tx, actor.businessId, clean);
      if (!result.changed) continue;
      changed += 1;
      changes.push({ sku: clean.scopeRef ?? "", before: result.before, after: amountText(clean), from: clean.effectiveFrom });
    }
    if (changed > 0) {
      await recordAudit(tx, {
        userId: actor.id,
        businessId: actor.businessId,
        action: "cost.products_set",
        entity: "cost_rule",
        entityId: "cogs:sku",
        after: { count: changed, changes },
      });
    }
    return { changed, unchanged: cleaned.length - changed };
  });
}

/** Removes one stretch of a cost, leaving those days without a cost (a gap). */
export async function removeCostPeriod(actor: CostActor, ruleId: unknown): Promise<void> {
  assertCanManage(actor);
  if (typeof ruleId !== "string" || ruleId === "") refuse("That cost period doesn't exist.");

  await db.$transaction(async (tx) => {
    await lockCostChanges(tx, actor.businessId);
    const rule = await tx.costRule.findFirst({ where: { id: ruleId as string, businessId: actor.businessId } });
    if (!rule) throw new AccessError(404, "That cost period doesn't exist (someone may have removed it already).");
    const stored = toStored(rule);
    await tx.costRule.delete({ where: { id: rule.id } });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
      action: "cost.removed",
      entity: "cost_rule",
      entityId: rule.id,
      before: {
        subject: subjectOf(stored),
        amountText: amountText(stored),
        from: stored.effectiveFrom === COST_BASELINE ? "the start" : formatDate(stored.effectiveFrom),
        until: stored.effectiveTo ? formatDate(stored.effectiveTo) : null,
      },
    });
  });
}

// ── Expenses ───────────────────────────────────────────────────────────────────────────────────

const expenseWords = (e: { category: string; amount: number; recurrence: "once" | "monthly" }): string =>
  `${e.category}, ${formatInrPrecise(e.amount)}${e.recurrence === "monthly" ? " a month" : ""}`;

/** Adds an expense, or changes the one with this id. */
export async function saveExpense(actor: CostActor, id: unknown, input: ExpenseInput): Promise<{ id: string }> {
  assertCanManage(actor);
  const checked = checkExpenseInput(input, await today(actor.businessId));
  if (!checked.ok) refuse(checked.error);
  const clean = checked.value;
  const data = {
    category: clean.category,
    amount: clean.amount,
    date: asDate(clean.date),
    recurrence: clean.recurrence,
    endDate: clean.endDate ? asDate(clean.endDate) : null,
    isFixed: clean.isFixed,
    note: clean.note,
  };

  return db.$transaction(async (tx) => {
    await lockCostChanges(tx, actor.businessId);
    if (typeof id === "string" && id !== "") {
      const existing = await tx.expense.findFirst({ where: { id, businessId: actor.businessId } });
      if (!existing) throw new AccessError(404, "That expense doesn't exist (someone may have removed it already).");
      await tx.expense.update({ where: { id }, data });
      await recordAudit(tx, {
        userId: actor.id,
        businessId: actor.businessId,
        action: "expense.updated",
        entity: "expense",
        entityId: id,
        before: { text: expenseWords({ category: existing.category, amount: Number(existing.amount), recurrence: existing.recurrence }) },
        after: { text: expenseWords(clean) },
      });
      return { id };
    }
    const created = await tx.expense.create({ data: { ...data, businessId: actor.businessId }, select: { id: true } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "expense.created", entity: "expense", entityId: created.id, after: { text: expenseWords(clean) } });
    return created;
  });
}

export async function deleteExpense(actor: CostActor, id: unknown): Promise<void> {
  assertCanManage(actor);
  if (typeof id !== "string" || id === "") refuse("That expense doesn't exist.");

  await db.$transaction(async (tx) => {
    await lockCostChanges(tx, actor.businessId);
    const existing = await tx.expense.findFirst({ where: { id: id as string, businessId: actor.businessId } });
    if (!existing) throw new AccessError(404, "That expense doesn't exist (someone may have removed it already).");
    await tx.expense.delete({ where: { id: existing.id } });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
      action: "expense.deleted",
      entity: "expense",
      entityId: existing.id,
      before: { text: expenseWords({ category: existing.category, amount: Number(existing.amount), recurrence: existing.recurrence }) },
    });
  });
}
