// A stand-in for the internet in tests: answers each request from a function, records what was sent, and waits instantly.
import type { Http } from "./http";

export type Reply = { status?: number; body?: unknown; raw?: string; headers?: Record<string, string> } | Error;
export type Call = { url: string; method: string; headers: Record<string, string>; body: unknown; n: number };

/** What a request sent: JSON as an object, a form as an object of its fields. */
function parsedBody(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return Object.fromEntries(new URLSearchParams(text));
  }
}

export function fakeHttp(answer: (call: Call) => Reply) {
  const calls: Call[] = [];
  const waits: number[] = [];
  const http: Http = {
    async fetch(input, init) {
      const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([key, value]) => [key.toLowerCase(), value]));
      const call: Call = { url: String(input), method: init?.method ?? "GET", headers, body: typeof init?.body === "string" ? parsedBody(init.body) : undefined, n: calls.length + 1 };
      calls.push(call);
      const reply = answer(call);
      if (reply instanceof Error) throw reply;
      return new Response(reply.raw ?? JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200, headers: reply.headers });
    },
    async wait(ms) {
      waits.push(ms);
    },
  };
  return { http, calls, waits };
}
