import { describe, expect, it } from "vitest";
import { fakeHttp } from "./fake-http";
import { createGokwikConnector, toSettlementRow, type SettlementItem } from "./gokwik";
import { ConnectorError, type CollectContext } from "./types";

const item = (over: Partial<SettlementItem> = {}): SettlementItem => ({
  transaction_type: "Payment",
  payment_id: "KWIKEB123TEST45MP",
  reference_id: "KWIKEB123TEST45MP",
  platform_order_id: "#ORD70924",
  amount: 18490,
  fee: 517.72,
  tax: 93.19,
  additional_fees: 1,
  additional_tax: 0.18,
  credit: 17879.09,
  debit: 0,
  payment_method: "cc",
  transaction_date: "2026-07-14T13:09:58.560Z",
  settlement_utr: "BANK12345",
  settlement_date: "2026-07-15T00:00:00.000Z",
  ...over,
});
const keys = { appId: "app-id-1", appSecret: "app-secret-xyz" };
const ctx = (over: Partial<CollectContext> = {}): CollectContext => ({ keys, account: "19eo95gb43g2", cursor: {}, now: new Date("2026-12-16T05:00:00Z"), latestOrderAt: null, allowLocal: false, ...over });

describe("toSettlementRow", () => {
  it("maps an entry: fees and tax include the additional ones, the order number loses its #", () => {
    expect(toSettlementRow(item())).toMatchObject({ type: "Payment", paymentId: "KWIKEB123TEST45MP", orderRef: "ORD70924", amount: 18490, fee: 518.72, tax: 93.37, credit: 17879.09, debit: 0, method: "cc", utr: "BANK12345" });
  });
  it("falls back to the reference id, and skips an entry with no id at all", () => {
    expect(toSettlementRow(item({ payment_id: null }))?.paymentId).toBe("KWIKEB123TEST45MP");
    expect(toSettlementRow(item({ payment_id: null, reference_id: null }))).toBeNull();
  });
});

describe("GoKwik connector", () => {
  it("reads one day at a time with the app headers, ending three days before today (IST)", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { items: [item()], count: 1 } }));
    const jobs = await createGokwikConnector(http).collect(ctx({ cursor: { settlements: "2026-12-11" } }));
    expect(calls.map((c) => new URL(c.url).searchParams.get("from"))).toEqual(["2026-12-12", "2026-12-13"]);
    expect(calls.every((c) => new URL(c.url).searchParams.get("from") === new URL(c.url).searchParams.get("to"))).toBe(true);
    expect(calls[0].headers["gk-app-id"]).toBe("app-id-1");
    expect(calls[0].headers["gk-app-secret"]).toBe("app-secret-xyz");
    expect(jobs[0]).toMatchObject({ source: "gokwik", rows: 2, cursor: "2026-12-13" });
  });

  it("starts 30 days back the first time and never reads past the newest allowed day", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { items: [] } }));
    await createGokwikConnector(http).collect(ctx());
    const days = calls.map((c) => new URL(c.url).searchParams.get("from") as string);
    expect(days[0]).toBe("2026-11-14");
    expect(days.at(-1)! <= "2026-12-13").toBe(true);
    expect(days.length).toBeLessThanOrEqual(10);
  });

  it("does nothing when there is no new settled day yet", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { items: [] } }));
    const jobs = await createGokwikConnector(http).collect(ctx({ cursor: { settlements: "2026-12-13" } }));
    expect(calls).toHaveLength(0);
    expect(jobs[0]).toMatchObject({ rows: 0, cursor: "2026-12-13" });
  });

  it("follows pages until one comes back short", async () => {
    let n = 0;
    const { http, calls } = fakeHttp(() => {
      n += 1;
      return { body: { items: n === 1 ? Array.from({ length: 4000 }, (_v, i) => item({ payment_id: `P${i}` })) : [item({ payment_id: "LAST" })] } };
    });
    const jobs = await createGokwikConnector(http).collect(ctx({ cursor: { settlements: "2026-12-12" } }));
    expect(new URL(calls[1].url).searchParams.get("page_number")).toBe("2");
    expect(jobs[0].rows).toBe(4001);
  });

  it("keeps the days it read if a later day fails, and fails outright if the first day fails", async () => {
    let n = 0;
    const partial = fakeHttp(() => {
      n += 1;
      return n === 1 ? { body: { items: [item()] } } : { status: 500, body: {} };
    });
    const jobs = await createGokwikConnector(partial.http).collect(ctx({ cursor: { settlements: "2026-12-10" } }));
    expect(jobs[0]).toMatchObject({ rows: 1, cursor: "2026-12-11" });
    const first = fakeHttp(() => ({ status: 500, body: {} }));
    await expect(createGokwikConnector(first.http).collect(ctx({ cursor: { settlements: "2026-12-10" } }))).rejects.toBeInstanceOf(Error);
  });

  it("verify says when GoKwik refuses, points at switching v2 on, and never shows the keys", async () => {
    const { http } = fakeHttp(() => ({ status: 403, body: { message: "forbidden app-secret-xyz" } }));
    const result = await createGokwikConnector(http).verify(keys, "19eo95gb43g2", { allowLocal: false });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).toContain("v2");
    expect(JSON.stringify(result)).not.toContain("app-secret-xyz");
    expect(ConnectorError).toBeDefined();
  });

  it("verify passes when the API answers", async () => {
    const { http } = fakeHttp(() => ({ body: { items: [], count: 0 } }));
    const result = await createGokwikConnector(http).verify(keys, "19eo95gb43g2", { allowLocal: false });
    expect(result.ok).toBe(true);
  });
});
