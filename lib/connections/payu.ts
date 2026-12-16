// PayU's "Get Transaction Details" API (POST info.payu.in/merchant/postservice.php?form=2, command get_Transaction_Details): every payment attempt between two days, with its
// PayU id, the merchant's transaction id, amount, status, mode and bank. It is written as the CSV PayU's own transaction report would be, then goes through the same checks and
// importer as an uploaded file. The request is signed: hash = sha512(key|command|var1|salt), so the salt never leaves the app.
// Not yet tried against a real merchant: use Test key first. Settlements and refunds are not read here; import those reports as files.
import { createHash } from "node:crypto";
import { toCsv } from "./csv";
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

const DAY = 86_400_000;
const IST = 330 * 60_000;
const COMMAND = "get_Transaction_Details";
const FIRST_DAYS = 30;
const REREAD_DAYS = 2;
const MAX_DAYS_PER_SYNC = 10;
const HEADERS = ["PayU ID", "Merchant transaction ID", "Transaction date", "Amount", "Status", "Payment mode", "Bank", "Failure reason"] as const;

export type PayuTxn = Record<string, string | number | null | undefined>;

const base = (allowLocal: boolean) => (allowLocal && process.env.D2C_PAYU_BASE ? process.env.D2C_PAYU_BASE : "https://info.payu.in");
const istDay = (instant: Date) => new Date(instant.getTime() + IST).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);
const pick = (t: PayuTxn, ...names: string[]): string => {
  for (const n of names) {
    const v = t[n];
    if (v !== null && v !== undefined && String(v).trim() !== "") return String(v).trim();
  }
  return "";
};

export const signature = (key: string, salt: string, var1: string) => createHash("sha512").update(`${key}|${COMMAND}|${var1}|${salt}`).digest("hex");

export function transactionsCsv(items: readonly PayuTxn[]): { csv: string; rows: number } {
  const seen = new Set<string>();
  const body: string[][] = [];
  for (const t of items) {
    const id = pick(t, "mihpayid", "id");
    const txn = pick(t, "txnid");
    const date = pick(t, "addedon");
    const amount = pick(t, "transaction_amount", "amt", "amount");
    const status = pick(t, "status", "unmappedstatus");
    if ((!id && !txn) || !date || !amount || !status) continue;
    const key = id || txn;
    if (seen.has(key)) continue;
    seen.add(key);
    body.push([id, txn, date, amount, status, pick(t, "mode"), pick(t, "bankcode", "bank_name"), pick(t, "error_Message", "error_message", "field9")]);
  }
  return { csv: toCsv(HEADERS, body), rows: body.length };
}

export function createPayuConnector(http: Http = realHttp): Connector {
  async function readDay(day: string, key: string, salt: string, allowLocal: boolean): Promise<PayuTxn[]> {
    const form = new URLSearchParams({ key, command: COMMAND, var1: day, var2: day, hash: signature(key, salt, day) });
    const body = (await requestJson(`${base(allowLocal)}/merchant/postservice.php?form=2`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form.toString() }, http, { salt }, "PayU")) as { status?: number | string; msg?: string; Transaction_details?: unknown };
    if (Array.isArray(body.Transaction_details)) return body.Transaction_details as PayuTxn[];
    // PayU answers status 0 with a message both for "no transactions that day" and for a wrong key or hash.
    const msg = String(body.msg ?? "");
    if (/no transaction|not found|no record|0 transaction/i.test(msg)) return [];
    if (/hash|key|invalid|authenticat/i.test(msg)) throw new ConnectorError(`PayU refused the merchant key or salt: ${msg}`, true);
    throw new ConnectorError(`PayU answered without any transactions: ${msg || "no message"}.`);
  }

  return {
    source: "payu",

    async verify(keys, account, { allowLocal }): Promise<VerifyResult> {
      try {
        const day = addDays(istDay(new Date()), -1);
        const rows = await readDay(day, account, keys.salt ?? "", allowLocal);
        return { ok: true, detail: `PayU accepted the merchant key and salt (${rows.length} transactions on ${day}).` };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "PayU couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, account, cursor, now, allowLocal } = context;
      const today = istDay(now);
      const first = cursor.transactions ? addDays(cursor.transactions, -REREAD_DAYS) : addDays(today, -(FIRST_DAYS - 1));
      const items: PayuTxn[] = [];
      let done = cursor.transactions ?? null;
      let day = first;
      for (let i = 0; i < MAX_DAYS_PER_SYNC && day <= today; i += 1, day = addDays(day, 1)) {
        try {
          items.push(...(await readDay(day, account, keys.salt ?? "", allowLocal)));
        } catch (error) {
          if (done === (cursor.transactions ?? null)) throw error;
          break;
        }
        done = day;
      }
      const csv = transactionsCsv(items);
      return [{ report: "transactions", source: "payu", reportType: "transactions", label: "transactions", csv: csv.csv, rows: csv.rows, cursor: done ?? today }];
    },
  };
}

export const payuConnector = createPayuConnector();
