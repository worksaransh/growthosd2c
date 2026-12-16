// Webhooks against the real database: only a current, active address is accepted, every other call gets the same "not found", a payload is kept as it arrived
// (its header names but not their values), old ones are removed, one brand never sees another's, and only people who manage accounts can touch any of it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/webhooks/[source]/[token]/route";
import { AccessError } from "@/lib/access/errors";
import { db } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { KEEP_DAYS, MAX_BODY_BYTES, clearEvents, createEndpoints, deleteEndpoint, listEndpoints, listEvents, receive, rotateEndpoint, setEndpointActive, type WebhookActor } from "./service";

process.env.AUTH_SECRET ||= "a-test-auth-secret-that-is-long-enough";

let a: Tenant, b: Tenant;
const createEndpoint = async (actor: WebhookActor, source: string) => (await createEndpoints(actor, [{ source, name: "t" }]))[0];
let owner: WebhookActor, ownerB: WebhookActor, analyst: WebhookActor;
const call = (token: string, body = '{"awb":"AWB1","status":"DELIVERED"}', source = "prozo") => receive({ source, token, contentType: "application/json", userAgent: "Prozo/1.0", headerNames: ["content-type", "x-signature"], body });

beforeAll(async () => {
  a = await createTenant("webhooks-a");
  b = await createTenant("webhooks-b");
  owner = { id: a.userId, businessId: a.businessId, permissions: ["admin.users"] } as WebhookActor;
  ownerB = { id: b.userId, businessId: b.businessId, permissions: ["admin.users"] } as WebhookActor;
  analyst = { id: a.userId, businessId: a.businessId, permissions: ["view.revenue"] } as unknown as WebhookActor;
});
beforeEach(async () => {
  await db.webhookEndpoint.deleteMany({ where: { businessId: a.businessId } });
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

describe("webhook addresses", () => {
  it("are made only by people who manage accounts, and only for a platform that may call", async () => {
    await expect(createEndpoint(analyst, "prozo")).rejects.toBeInstanceOf(AccessError);
    await expect(createEndpoint(owner, "shiprocket")).rejects.toBeInstanceOf(AccessError);
    await expect(listEvents(analyst)).rejects.toBeInstanceOf(AccessError);
  });

  it("keep only a hash of the token, and show the whole address once", async () => {
    const { token } = await createEndpoint(owner, "prozo");
    expect(token.length).toBeGreaterThanOrEqual(40);
    const row = await db.webhookEndpoint.findFirstOrThrow({ where: { businessId: a.businessId } });
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row.tokenHint).toBe(token.slice(-4));
    expect((await listEndpoints(owner))[0]).toMatchObject({ source: "prozo", hint: token.slice(-4), active: true });
  });
});

describe("several addresses", () => {
  it("makes up to ten at once, each named, of any kind, and refuses more or unknown kinds", async () => {
    const made = await createEndpoints(owner, [{ source: "prozo", name: "Brand A warehouse" }, { source: "prozo", name: "Brand B warehouse" }, { source: "gokwik", name: "" }, { source: "custom", name: "Zapier" }]);
    expect(made.map((m) => m.name)).toEqual(["Brand A warehouse", "Brand B warehouse", "GoKwik", "Zapier"]);
    expect(new Set(made.map((m) => m.token)).size).toBe(4);
    expect((await listEndpoints(owner)).map((e) => e.name).sort()).toEqual(["Brand B warehouse", "GoKwik", "Brand A warehouse", "Zapier"]);
    await expect(createEndpoints(owner, Array.from({ length: 11 }, () => ({ source: "custom", name: "x" })))).rejects.toBeInstanceOf(AccessError);
    await expect(createEndpoints(owner, [{ source: "shiprocket", name: "x" }])).rejects.toBeInstanceOf(AccessError);
    await expect(createEndpoints(owner, [])).rejects.toBeInstanceOf(AccessError);
  });

  it("keep each one's calls apart, and renew, pause and delete one without touching the others", async () => {
    const [x, y] = await createEndpoints(owner, [{ source: "custom", name: "X" }, { source: "custom", name: "Y" }]);
    await call(x.token, "to x", "custom");
    await call(y.token, "to y", "custom");
    expect((await listEvents(owner)).map((e) => `${e.endpointName}:${e.body}`).sort()).toEqual(["X:to x", "Y:to y"]);
    await setEndpointActive(owner, x.id, false);
    expect(await call(x.token, "p", "custom")).toMatchObject({ ok: false, status: 404 });
    expect(await call(y.token, "still", "custom")).toEqual({ ok: true });
    await deleteEndpoint(owner, x.id);
    expect((await listEndpoints(owner)).map((e) => e.name)).toEqual(["Y"]);
  });

  it("are never reachable through another brand's actor, and a stored-only kind doesn't touch parcels", async () => {
    const [m] = await createEndpoints(owner, [{ source: "custom", name: "Mine" }]);
    await expect(rotateEndpoint(ownerB, m.id)).rejects.toMatchObject({ status: 404 });
    await expect(deleteEndpoint(ownerB, m.id)).rejects.toMatchObject({ status: 404 });
    await expect(setEndpointActive(ownerB, m.id, false)).rejects.toMatchObject({ status: 404 });
    expect(await call(m.token, '{"awb":"AWB9","status":"DELIVERED"}', "custom")).toEqual({ ok: true });
    expect(await db.shipment.count({ where: { businessId: a.businessId, awb: "AWB9" } })).toBe(0);
  });
});

describe("receiving a call", () => {
  it("keeps the payload exactly as sent, with header names but never their values", async () => {
    const { token } = await createEndpoint(owner, "prozo");
    expect(await call(token, "not json at all {")).toEqual({ ok: true });
    const [event] = await listEvents(owner);
    expect(event).toMatchObject({ source: "prozo", body: "not json at all {", contentType: "application/json", userAgent: "Prozo/1.0", headerNames: ["content-type", "x-signature"] });
    expect((await listEndpoints(owner))[0].lastReceivedAt).not.toBeNull();
  });

  it("gives every wrong address the same plain not-found", async () => {
    const { token } = await createEndpoint(owner, "prozo");
    for (const result of [await call("x".repeat(43)), await call("short"), await call(token, "{}", "shiprocket")]) expect(result).toEqual({ ok: false, status: 404, error: "Not found." });
  });

  it("stops the old address the moment a new one is made", async () => {
    const made = await createEndpoint(owner, "prozo");
    const first = made.token;
    const second = (await rotateEndpoint(owner, made.id)).token;
    expect(await call(first)).toMatchObject({ ok: false, status: 404 });
    expect(await call(second)).toEqual({ ok: true });
  });

  it("ignores calls while paused, and listens again on resume", async () => {
    const { token, id: endpointId } = await createEndpoint(owner, "prozo");
    await setEndpointActive(owner, endpointId, false);
    expect(await call(token)).toMatchObject({ ok: false, status: 404 });
    await setEndpointActive(owner, endpointId, true);
    expect(await call(token)).toEqual({ ok: true });
  });

  it("refuses a body over the limit and stores nothing for it", async () => {
    const { token } = await createEndpoint(owner, "prozo");
    const before = await db.webhookEvent.count({ where: { businessId: a.businessId } });
    expect(await call(token, "x".repeat(MAX_BODY_BYTES + 1))).toMatchObject({ ok: false, status: 413 });
    expect(await db.webhookEvent.count({ where: { businessId: a.businessId } })).toBe(before);
  });

  it("removes calls older than the keep period when a new one arrives", async () => {
    const { token } = await createEndpoint(owner, "prozo");
    const endpoint = await db.webhookEndpoint.findFirstOrThrow({ where: { businessId: a.businessId } });
    await db.webhookEvent.create({ data: { businessId: a.businessId, endpointId: endpoint.id, source: "prozo", receivedAt: new Date(Date.now() - (KEEP_DAYS + 1) * 86_400_000), headerNames: "", body: "old", bodySize: 3 } });
    await call(token, "new");
    const bodies = (await listEvents(owner, 100)).map((e) => e.body);
    expect(bodies).toContain("new");
    expect(bodies).not.toContain("old");
  });

  it("files a call under the brand whose address it was, and shows one brand nothing of another's", async () => {
    const tokenB = (await createEndpoint(ownerB, "prozo")).token;
    await call(tokenB, "for brand B");
    expect((await listEvents(ownerB)).map((e) => e.body)).toEqual(["for brand B"]);
    expect((await listEvents(owner, 100)).map((e) => e.body)).not.toContain("for brand B");
  });

  it("clears a brand's stored calls on request, and only that brand's", async () => {
    await call((await createEndpoint(owner, "prozo")).token);
    expect(await clearEvents(owner)).toBeGreaterThan(0);
    expect(await listEvents(owner)).toEqual([]);
    expect((await listEvents(ownerB)).length).toBe(1);
  });
});

describe("the public route", () => {
  const ask = (token: string, body: string) => POST(new Request("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" }, body }), { params: Promise.resolve({ source: "prozo", token }) } as never);

  it("answers 200 to a real address and 404 to a wrong one, and says nothing else", async () => {
    resetRateLimits();
    const { token } = await createEndpoint(owner, "prozo");
    const ok = await ask(token, '{"a":1}');
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
    const wrong = await ask("y".repeat(43), "{}");
    expect(wrong.status).toBe(404);
    expect(await wrong.json()).toEqual({ error: "Not found." });
  });

  it("refuses a body that declares itself too large before reading it", async () => {
    const { token } = await createEndpoint(owner, "prozo");
    const res = await POST(new Request("http://localhost/x", { method: "POST", headers: { "content-length": String(MAX_BODY_BYTES + 10) }, body: "{}" }), { params: Promise.resolve({ source: "prozo", token }) } as never);
    expect(res.status).toBe(413);
  });
});
