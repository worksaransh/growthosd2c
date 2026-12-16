// GoKwik's abandoned-cart report: checkouts a buyer started and did not finish. Kept per brand with the step they left at, what they were buying, the value and the
// campaign link they came through. The cart row keeps no buyer details, only a salted one-way fingerprint of the phone and email (buyer-key.ts). The name, phone and email go to the sales team's call list (cart_leads) and nowhere else; the address and cart link are never stored. Safe to read again: a cart is
// matched by GoKwik's id, so the same report changes nothing and a later read refreshes what changed.
import { parse } from "csv-parse/sync";
import { channelOf } from "@/lib/attribution/channel";
import { syncLeads } from "@/lib/leads/leads";
import { emailKey, phoneKey } from "./buyer-key";
import { parseGokwikTime } from "@/lib/payments/gokwik";
import type { PrismaClient } from "@/generated/prisma/client";

export type AbandonedCartRow = {
  id: string;
  createdAt: Date;
  lastActivityAt: Date | null;
  amount: number;
  discountTotal: number;
  dropStage: string | null;
  product: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  channel: string;
  landingPage: string | null;
  referrer: string | null;
  discountCode: string | null;
  riskFlag: string | null;
  customerType: string | null;
  phoneKey: string | null;
  emailKey: string | null;
  /** Read only to make the buyer a lead for the sales team (lib/leads/leads.ts); never written to the cart row itself. */
  buyerName: string | null;
  buyerPhone: string | null;
  buyerEmail: string | null;
};

const text = (v: string | undefined, max = 200): string | null => {
  const t = (v ?? "").trim();
  return t === "" || t.toLowerCase() === "na" || t.toLowerCase() === "blank" ? null : t.slice(0, max);
};
const money = (v: string | undefined): number => {
  const n = Number((v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

export function parseAbandonedCarts(csvText: string): { rows: AbandonedCartRow[]; skipped: number } {
  const records = parse(csvText.replace(/^﻿/, ""), { columns: true, skip_empty_lines: true, relax_column_count: true, bom: true }) as Record<string, string>[];
  const rows: AbandonedCartRow[] = [];
  let skipped = 0;
  for (const r of records) {
    const id = text(r["ID"]);
    const createdAt = parseGokwikTime(r["Created At"]);
    if (!id || !createdAt || money(r["Amount"]) <= 0) {
      skipped += 1;
      continue;
    }
    const utmSource = text(r["Utm Source"]);
    const utmMedium = text(r["Utm Medium"]);
    rows.push({
      id,
      createdAt,
      lastActivityAt: parseGokwikTime(r["Updated At"]),
      amount: money(r["Amount"]),
      discountTotal: money(r["Discount Total"]),
      dropStage: text(r["Drop Stage"]),
      product: text(r["Variant title"], 160),
      utmSource,
      utmMedium,
      utmCampaign: text(r["Utm Campaign"], 160),
      channel: channelOf({ source: utmSource, sourceType: null, utmSource, utmMedium }),
      landingPage: text(r["Landing Page"], 160),
      referrer: text(r["Origin Referrer"], 160),
      discountCode: text(r["Discount Code"], 60),
      riskFlag: text(r["Risk Flag"], 40),
      customerType: text(r["Customer Type - Gokwik"], 20),
      phoneKey: phoneKey(r["Phone Number"]),
      emailKey: emailKey(r["Email ID"]),
      buyerName: text(r["Customer Name"], 120),
      buyerPhone: text(r["Phone Number"], 40),
      buyerEmail: text(r["Email ID"], 120),
    });
  }
  return { rows, skipped };
}

export async function saveAbandonedCarts(db: PrismaClient, businessId: string, rows: readonly AbandonedCartRow[]): Promise<{ created: number; updated: number; leads: number }> {
  const existing = new Set((await db.abandonedCart.findMany({ where: { businessId, gokwikId: { in: rows.map((r) => r.id) } }, select: { gokwikId: true } })).map((r) => r.gokwikId));
  const data = (r: AbandonedCartRow) => ({
    createdAt: r.createdAt,
    lastActivityAt: r.lastActivityAt,
    amount: r.amount,
    discountTotal: r.discountTotal,
    dropStage: r.dropStage,
    product: r.product,
    utmSource: r.utmSource,
    utmMedium: r.utmMedium,
    utmCampaign: r.utmCampaign,
    channel: r.channel,
    landingPage: r.landingPage,
    referrer: r.referrer,
    discountCode: r.discountCode,
    riskFlag: r.riskFlag,
    customerType: r.customerType,
    phoneKey: r.phoneKey,
    emailKey: r.emailKey,
  });
  for (let i = 0; i < rows.length; i += 300) {
    await db.$transaction(rows.slice(i, i + 300).map((r) => db.abandonedCart.upsert({ where: { businessId_gokwikId: { businessId, gokwikId: r.id } }, create: { businessId, gokwikId: r.id, ...data(r) }, update: data(r) })));
  }
  const updated = rows.filter((r) => existing.has(r.id)).length;
  const leads = await syncLeads(db, businessId, rows);
  return { created: rows.length - updated, updated, leads };
}
