import { describe, expect, it } from "vitest";
import { fakeHttp } from "./fake-http";
import { requestJson } from "./http";
import { ConnectorError } from "./types";

const KEYS = { accessToken: "shpat_0123456789abcdef" };
const ask = (http: ReturnType<typeof fakeHttp>["http"]) => requestJson("https://example.test/x", {}, http, KEYS, "Shopify");

describe("requestJson", () => {
  it("returns the platform's JSON", async () => {
    const { http } = fakeHttp(() => ({ body: { ok: 1 } }));
    expect(await ask(http)).toEqual({ ok: 1 });
  });

  it("retries a busy platform with a growing wait, then succeeds", async () => {
    const { http, calls, waits } = fakeHttp((call) => (call.n < 3 ? { status: 503 } : { body: { done: true } }));
    expect(await ask(http)).toEqual({ done: true });
    expect(calls).toHaveLength(3);
    expect(waits).toEqual([1000, 2000]);
  });

  it("waits as long as the platform asks (within reason)", async () => {
    const { http, waits } = fakeHttp((call) => (call.n === 1 ? { status: 429, headers: { "retry-after": "3" } } : call.n === 2 ? { status: 429, headers: { "retry-after": "900" } } : { body: {} }));
    await ask(http);
    expect(waits).toEqual([3000, 60_000]);
  });

  it("gives up after a few tries and says so", async () => {
    const { http, calls } = fakeHttp(() => ({ status: 500 }));
    await expect(ask(http)).rejects.toThrow(/busy or having trouble/);
    expect(calls).toHaveLength(5);
  });

  it("retries a network failure and never repeats the key from its message", async () => {
    const { http, calls } = fakeHttp(() => new Error(`socket closed for ${KEYS.accessToken}`));
    const error = await ask(http).catch((caught) => caught as Error);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/Couldn't reach Shopify/);
    expect((error as Error).message).not.toContain(KEYS.accessToken);
    expect(calls).toHaveLength(5);
  });

  it("doesn't retry a refused key, and says someone has to act", async () => {
    for (const status of [401, 403]) {
      const { http, calls } = fakeHttp(() => ({ status }));
      const error = (await ask(http).catch((caught) => caught)) as ConnectorError;
      expect(error).toBeInstanceOf(ConnectorError);
      expect(error.needsAttention).toBe(true);
      expect(error.message).toMatch(/refused the key/);
      expect(calls).toHaveLength(1);
    }
  });

  it("flags a missing account", async () => {
    const { http } = fakeHttp(() => ({ status: 404 }));
    const error = (await ask(http).catch((caught) => caught)) as ConnectorError;
    expect(error.needsAttention).toBe(true);
    expect(error.message).toMatch(/doesn't exist/);
  });

  it("takes the key out of the platform's own error text", async () => {
    const { http } = fakeHttp(() => ({ status: 400, body: { error: { message: `Invalid token ${KEYS.accessToken}` } } }));
    const error = (await ask(http).catch((caught) => caught)) as ConnectorError;
    expect(error.message).toBe("Shopify said: Invalid token [key]");
    expect(error.needsAttention).toBe(false);
  });

  it("reads an error that is a code with a description, or only a code", async () => {
    const withText = fakeHttp(() => ({ status: 400, body: { error: "invalid_client", error_description: "The client is wrong" } }));
    await expect(ask(withText.http)).rejects.toThrow("Shopify said: The client is wrong");
    const codeOnly = fakeHttp(() => ({ status: 400, body: { error: "invalid_request" } }));
    await expect(ask(codeOnly.http)).rejects.toThrow("Shopify said: invalid_request");
  });

  it("refuses an answer that isn't JSON", async () => {
    const { http } = fakeHttp(() => ({ raw: "<html>oops</html>" }));
    await expect(ask(http)).rejects.toThrow(/isn't readable/);
  });
});
