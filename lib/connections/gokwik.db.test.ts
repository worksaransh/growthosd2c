// A GoKwik settlements sync end to end against the real database: the key is checked, the settlements are read, and the payment, its fee and its payout land in the
// brand's own payment tables; a second read of the same days changes nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { fakeHttp, type Reply } from "./fake-http";
import { createGokwikConnector } from "./gokwik";
import { runConnection, type RunDeps } from "./runner";
import { saveConnection, type ConnectionActor } from "./service";

process.env.AUTH_SECRET ||= "a-test-auth-secret-that-is-long-enough";

const NOW = new Date("2026-12-16T10:00:00Z");
const keys = { appId: "app-id-1", appSecret: "app-secret-xyz" };
const entry = (id: string, type = "Payment") => ({
  transaction_type: type,
  payment_id: id,
  platform_order_id: "#9001",
  amount: 1000,
  fee: 20,
  tax: 3.6,
  credit: 976.4,
  debit: 0,
  payment_method: "upi",
  transaction_date: "2026-12-11T10:00:00.000Z",
  settlement_utr: "UTR-1",
  settlement_date: "2026-12-12T00:00:00.000Z",
});
const { http } = fakeHttp((call): Reply => {
  const day = new URL(call.url).searchParams.get("from");
  return { body: { items: day === "2026-12-12" ? [entry("KW-PAY-1"), { ...entry("RKWIK-REF-1", "Refund"), amount: 300, credit: 0, debit: 300, fee: 0, tax: 0 }] : [] } };
});
const connectors = { gokwik: createGokwikConnector(http) };

describe("GoKwik settlements sync", () => {
  let t: Tenant;
  let owner: ConnectionActor;
  const deps: RunDeps = { connectors, now: () => NOW, allowLocal: false, advance: async () => undefined };

  beforeAll(async () => {
    t = await createTenant("gokwik-sync");
    owner = { id: t.userId, businessId: t.businessId, permissions: ["admin.users"] } as ConnectionActor;
  });
  afterAll(async () => t?.dispose());

  it("reads the settlements and writes the payment, its fee and its payout", async () => {
    await saveConnection(owner, { source: "gokwik", account: "19eo95gb43g2", keys }, { connectors, allowLocal: false, now: () => NOW });
    const conn = await db.connection.findFirstOrThrow({ where: { businessId: t.businessId, source: "gokwik" } });
    // The first read goes 30 days back, ten days a sync, so a month's backlog arrives over three runs.
    for (let i = 0; i < 3; i += 1) expect(await runConnection(conn.id, "manual", deps)).toBe("ok");
    const payment = await db.transaction.findFirstOrThrow({ where: { businessId: t.businessId, gateway: "gokwik", gatewayTransactionId: "KW-PAY-1" } });
    expect(Number(payment.amount)).toBe(1000);
    expect(Number(payment.gatewayFee)).toBe(20);
    expect(payment.settlementRef).toBe("UTR-1");
    const refund = await db.paymentRefund.findFirstOrThrow({ where: { businessId: t.businessId, gateway: "gokwik", refundKey: "RKWIK-REF-1" } });
    expect(Number(refund.amount)).toBe(300);
    expect(await db.paymentSettlement.count({ where: { businessId: t.businessId, gateway: "gokwik" } })).toBe(1);
    expect((await db.connection.findUniqueOrThrow({ where: { id: conn.id } })).cursor).toMatchObject({ settlements: "2026-12-13" });
  });

  it("reading again adds nothing", async () => {
    const conn = await db.connection.findFirstOrThrow({ where: { businessId: t.businessId, source: "gokwik" } });
    await db.connection.update({ where: { id: conn.id }, data: { cursor: { settlements: "2026-12-11" } } });
    expect(await runConnection(conn.id, "manual", deps)).toBe("ok");
    expect(await db.transaction.count({ where: { businessId: t.businessId, gateway: "gokwik" } })).toBe(1);
    expect(await db.paymentRefund.count({ where: { businessId: t.businessId, gateway: "gokwik" } })).toBe(1);
  });
});
