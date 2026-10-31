import { auth } from "@/auth";
import { ImportError } from "./errors";

export type ApiUser = { id: string; businessId: string; email: string };

/** The signed-in user. API routes are outside the proxy's reach, so every one of them checks for itself. */
export async function apiUser(): Promise<ApiUser> {
  const session = await auth();
  if (!session?.user?.id) throw new ImportError(401, "Please sign in again.");
  return { id: session.user.id, businessId: session.user.businessId, email: session.user.email ?? "" };
}

/** Refuses state-changing requests that came from another website (a browser always sends Origin on those). */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (origin === null) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (new URL(origin).host !== host) throw new ImportError(403, "That request came from another site, so it was refused.");
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ImportError) return Response.json({ error: error.message }, { status: error.status });
  console.error(error);
  return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (body !== null && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // fall through to the error below
  }
  throw new ImportError(400, "The request body wasn't valid.");
}
