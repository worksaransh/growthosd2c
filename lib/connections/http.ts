// Talking to a platform: a timeout, a few patient retries when it says "slow down" or has a hiccup, and errors that say what to do and never carry a key.
import { scrub } from "./vault";
import { ConnectorError } from "./types";

export type Wait = (ms: number) => Promise<void>;
export const realWait: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export type Http = { fetch: typeof fetch; wait: Wait };
export const realHttp: Http = { fetch: (...args) => fetch(...args), wait: realWait };

const TIMEOUT_MS = 45_000;
const RETRIES = 4;

/**
 * A request that returns the platform's JSON. 429 and 5xx are retried with a growing wait (and the platform's own Retry-After when it gives one);
 * a refused key or a missing permission is not retried, and is flagged as needing a person.
 */
export async function requestJson(url: string, init: RequestInit, http: Http, keys: Record<string, string>, name: string, retries: number = RETRIES): Promise<unknown> {
  let last = `${name} didn't answer.`;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response: Response;
    try {
      response = await http.fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      last = `Couldn't reach ${name}: ${scrub(error instanceof Error ? error.message : String(error), keys)}`;
      if (attempt < retries) await http.wait(1000 * 2 ** attempt);
      continue;
    }
    if (response.status === 401 || response.status === 403) {
      throw new ConnectorError(`${name} refused the key (${response.status}). It may be wrong, revoked, or missing a permission the app needs. Replace it on this screen.`, true);
    }
    if (response.status === 404) throw new ConnectorError(`${name} says that address or account doesn't exist (404). Check it on this screen.`, true);
    if (response.status === 429 || response.status >= 500) {
      last = `${name} is busy or having trouble (${response.status}).`;
      const asked = Number(response.headers.get("retry-after"));
      if (attempt < retries) await http.wait(Number.isFinite(asked) && asked > 0 ? Math.min(asked, 60) * 1000 : 1000 * 2 ** attempt);
      continue;
    }
    const text = await response.text();
    let body: unknown;
    try {
      body = text === "" ? {} : JSON.parse(text);
    } catch {
      throw new ConnectorError(`${name} sent something that isn't readable (${response.status}).`);
    }
    if (!response.ok) {
      const failure = body as { error?: unknown; error_description?: unknown };
      const nested = typeof failure.error === "object" && failure.error !== null ? (failure.error as { message?: unknown }).message : undefined;
      // Platforms word an error three ways: { error: { message } }, { error: "code", error_description } and { error: "code" }.
      const message = [nested, failure.error_description, failure.error].find((part): part is string => typeof part === "string" && part !== "") ?? `error ${response.status}`;
      throw new ConnectorError(`${name} said: ${scrub(message, keys)}`);
    }
    return body;
  }
  throw new ConnectorError(last);
}
