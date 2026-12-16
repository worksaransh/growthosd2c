import { MAX_BODY_BYTES, receive } from "@/lib/webhooks/service";

export const dynamic = "force-dynamic";

/**
 * Where a platform calls to say something happened. It is outside the sign-in on purpose (the platform can't sign in); the long token in the address is what
 * proves who is calling, and every wrong or unknown address gets the same plain "not found".
 */
export async function POST(request: Request, ctx: RouteContext<"/api/webhooks/[source]/[token]">) {
  const { source, token } = await ctx.params;
  // Refuse a body that says it is too big before reading it, then check again on what was actually read.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return Response.json({ error: "Too large." }, { status: 413 });
  const body = await request.text();
  const result = await receive({
    source,
    token,
    contentType: request.headers.get("content-type"),
    userAgent: request.headers.get("user-agent"),
    headerNames: [...request.headers.keys()],
    body,
  });
  return result.ok ? Response.json({ ok: true }) : Response.json({ error: result.error }, { status: result.status });
}
