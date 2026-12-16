// GoKwik's Settlement Details API v2 (GET /v2/settlements/recon). It serves the same rows as the dashboard's Raw Settlement Report: every payment, refund, adjustment and
// reward entry, with the fee, tax, what was credited or debited and the bank reference (UTR). They are read into the same payment tables the file import fills, so
// a payment, its cost and its payout appear without anyone downloading a report.
// What the API allows (GoKwik's integration document v1.0.0): one settlement day per request (from and to no more than a day apart), a settlement date at least two
// days old, 500 to 4000 rows a page, and the app id and secret as the headers gk-app-id and gk-app-secret. GoKwik must switch v2 on for the account first.
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";
import type { GkSettlementRow } from "@/lib/payments/gokwik";

const DAY = 86_400_000;
const IST = 330 * 60_000;
/** The newest settlement day asked for: three days back, so it is safely past GoKwik's two-day delay. */
const LAG_DAYS = 3;
const FIRST_DAYS = 30;
/** One sync reads at most this many days, so a long gap catches up over a few runs. */
const MAX_DAYS_PER_SYNC = 10;
const PAGE_SIZE = 4000;
const MAX_PAGES = 50;

export type SettlementItem = {
  transaction_type?: string;
  payment_id?: string | null;
  reference_id?: string | null;
  platform_order_id?: string | null;
  amount?: number | string | null;
  fee?: number | string | null;
  tax?: number | string | null;
  additional_fees?: number | string | null;
  additional_tax?: number | string | null;
  credit?: number | string | null;
  debit?: number | string | null;
  payment_method?: string | null;
  transaction_date?: string | null;
  settlement_utr?: string | null;
  settlement_date?: string | null;
};

const num = (v: number | string | null | undefined): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const when = (v: string | null | undefined): Date | null => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const text = (v: string | null | undefined): string | null => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};

/** One API entry as a row the payment loader reads. Entries with no id at all (nothing to match them by) are skipped by the caller. */
export function toSettlementRow(item: SettlementItem): GkSettlementRow | null {
  const paymentId = text(item.payment_id) ?? text(item.reference_id);
  if (!paymentId) return null;
  return {
    type: text(item.transaction_type) ?? "Payment",
    paymentId,
    orderRef: text(item.platform_order_id)?.replace(/^#+/, "") ?? null,
    amount: r2(num(item.amount)),
    fee: r2(num(item.fee) + num(item.additional_fees)),
    tax: r2(num(item.tax) + num(item.additional_tax)),
    debit: r2(num(item.debit)),
    credit: r2(num(item.credit)),
    method: text(item.payment_method),
    at: when(item.transaction_date),
    utr: text(item.settlement_utr),
    settledAt: when(item.settlement_date),
  };
}

const istDay = (instant: Date) => new Date(instant.getTime() + IST).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);

const base = (allowLocal: boolean) => (allowLocal && process.env.D2C_GOKWIK_BASE ? process.env.D2C_GOKWIK_BASE : "https://gkx.gokwik.co");

export function createGokwikConnector(http: Http = realHttp): Connector {
  const headers = (keys: Record<string, string>) => ({ "gk-app-id": keys.appId ?? "", "gk-app-secret": keys.appSecret ?? "" });

  async function readDay(day: string, keys: Record<string, string>, allowLocal: boolean): Promise<{ rows: GkSettlementRow[]; skipped: number }> {
    const rows: GkSettlementRow[] = [];
    let skipped = 0;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const url = `${base(allowLocal)}/v2/settlements/recon?from=${day}&to=${day}&page_size=${PAGE_SIZE}&page_number=${page}`;
      const body = (await requestJson(url, { headers: headers(keys) }, http, keys, "GoKwik")) as { items?: SettlementItem[]; count?: number };
      const items = body.items ?? [];
      for (const item of items) {
        const row = toSettlementRow(item);
        if (row) rows.push(row);
        else skipped += 1;
      }
      // GoKwik: fewer rows than the page size (or none) means there is no further page.
      if (items.length < PAGE_SIZE) return { rows, skipped };
    }
    throw new ConnectorError(`GoKwik returned more than ${MAX_PAGES} pages for ${day}. Import that day's Raw Settlement Report from the dashboard instead.`);
  }

  return {
    source: "gokwik",

    async verify(keys, account, { allowLocal }): Promise<VerifyResult> {
      const day = addDays(istDay(new Date()), -LAG_DAYS);
      try {
        const url = `${base(allowLocal)}/v2/settlements/recon?from=${day}&to=${day}&page_size=500&page_number=1`;
        await requestJson(url, { headers: headers(keys) }, http, keys, "GoKwik");
        return { ok: true, detail: `GoKwik accepted the app ID and secret for merchant ${account}: the settlements API (v2) answered for ${day}.` };
      } catch (error) {
        const message = error instanceof Error ? error.message : "GoKwik couldn't be reached.";
        // GoKwik switches v2 on per account, so a refusal usually means that hasn't happened yet.
        return { ok: false, error: /refused|401|403|unauthori[sz]ed|forbidden/i.test(message) ? `${message} If the app ID and secret are right, ask your GoKwik contact to switch on the Settlement Details API v2 for this merchant.` : message };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, cursor, now, allowLocal } = context;
      const last = addDays(istDay(now), -LAG_DAYS);
      const first = cursor.settlements ? addDays(cursor.settlements, 1) : addDays(last, -(FIRST_DAYS - 1));
      if (first > last) return [{ report: "settlements", source: "gokwik", reportType: "settlements", label: "settlements", csv: "", rows: 0, cursor: cursor.settlements ?? last }];

      const settlements: GkSettlementRow[] = [];
      let done = cursor.settlements ?? null;
      let day = first;
      for (let i = 0; i < MAX_DAYS_PER_SYNC && day <= last; i += 1, day = addDays(day, 1)) {
        try {
          const read = await readDay(day, keys, allowLocal);
          settlements.push(...read.rows);
        } catch (error) {
          // Days already read are kept; the next sync meets this error again first and reports it.
          if (done === cursor.settlements) throw error;
          break;
        }
        done = day;
      }
      return [{ report: "settlements", source: "gokwik", reportType: "settlements", label: "settlements", csv: "", rows: settlements.length, cursor: done ?? last, gokwik: settlements }];
    },
  };
}

export const gokwikConnector = createGokwikConnector();
