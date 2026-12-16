import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fakeHttp } from "./fake-http";
import { createPayuConnector, signature, transactionsCsv } from "./payu";
import type { CollectContext } from "./types";

const txn = (over: Record<string, string> = {}) => ({ mihpayid: "403993715530", txnid: "T1001", addedon: "2026-12-11 10:15:30", transaction_amount: "924.00", status: "success", mode: "UPI", bankcode: "UPI", error_Message: "No Error", ...over });
const keys = { salt: "very-secret-salt" };
const ctx = (over: Partial<CollectContext> = {}): CollectContext => ({ keys, account: "JPM7Fg", cursor: {}, now: new Date("2026-12-16T05:00:00Z"), latestOrderAt: null, allowLocal: false, ...over });

describe("PayU connector", () => {
  it("signs with sha512(key|command|var1|salt)", () => {
    expect(signature("JPM7Fg", "salt", "2026-12-11")).toBe(createHash("sha512").update("JPM7Fg|get_Transaction_Details|2026-12-11|salt").digest("hex"));
  });
  it("writes a PayU-style transactions CSV, dropping rows with no id, date, amount or status and repeats", () => {
    const { csv, rows } = transactionsCsv([txn(), txn(), txn({ mihpayid: "", txnid: "" }), txn({ mihpayid: "2", addedon: "" }), txn({ mihpayid: "3", status: "failure", error_Message: "Bank declined" })]);
    expect(rows).toBe(2);
    expect(csv.split("\r\n")[0]).toBe("PayU ID,Merchant transaction ID,Transaction date,Amount,Status,Payment mode,Bank,Failure reason");
    expect(csv).toContain("403993715530,T1001,2026-12-11 10:15:30,924.00,success,UPI,UPI,No Error");
  });
  it("posts a signed form per day, never the salt, and re-reads the last two days", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { status: 1, Transaction_details: [txn()] } }));
    const jobs = await createPayuConnector(http).collect(ctx({ cursor: { transactions: "2026-12-14" } }));
    expect(calls.map((c) => (c.body as Record<string, string>).var1)).toEqual(["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"]);
    const form = new Map(Object.entries(calls[0].body as Record<string, string>));
    expect(form.get("key")).toBe("JPM7Fg");
    expect(form.get("hash")).toBe(signature("JPM7Fg", keys.salt, "2026-12-12"));
    expect(JSON.stringify(calls[0].body)).not.toContain("very-secret-salt");
    expect(jobs[0]).toMatchObject({ source: "payu", reportType: "transactions", rows: 1, cursor: "2026-12-16" });
  });
  it("treats 'no transactions' as an empty day and a bad hash as needing attention", async () => {
    const empty = fakeHttp(() => ({ body: { status: 0, msg: "No transactions found" } }));
    expect((await createPayuConnector(empty.http).collect(ctx({ cursor: { transactions: "2026-12-16" } })))[0].rows).toBe(0);
    const bad = fakeHttp(() => ({ body: { status: 0, msg: "Invalid hash" } }));
    const result = await createPayuConnector(bad.http).verify(keys, "JPM7Fg", { allowLocal: false });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("very-secret-salt");
  });
});
