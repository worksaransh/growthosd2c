import { auth } from "@/auth";
import { preferredBrand } from "@/lib/access/brand-cookie";
import { checkSession } from "@/lib/access/current-user";
import { canImportSource, type PermissionKey } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { allow, API_LIMIT, API_WINDOW_MS } from "@/lib/rate-limit";
import { ImportError } from "./errors";

export type ApiUser = { id: string; businessId: string; email: string; permissions: ReadonlySet<PermissionKey> };

/**
 * The signed-in user, as the database says they are now. API routes are outside the proxy's reach, so
 * every one of them checks for itself: a valid cookie isn't enough if the account has since been
 * disabled or its password changed, and someone still on a temporary password can't use the app yet.
 */
export async function apiUser(): Promise<ApiUser> {
  const check = await checkSession(await auth(), await preferredBrand());
  if (check.status === "signed_out") throw new ImportError(401, "Please sign in again.");
  if (check.status === "ended") {
    throw new ImportError(401, check.reason === "disabled" ? "This account has been turned off." : "Your session has ended. Please sign in again.");
  }
  if (!allow(check.user.id, API_LIMIT, API_WINDOW_MS)) throw new ImportError(429, "Too many requests. Wait a minute and try again.");
  if (check.user.mustChangePassword) throw new ImportError(403, "Choose a new password before using the app.");
  if (check.user.mustSetUpTwoStep) throw new ImportError(403, "Set up two-step sign-in before using the app.");
  return { id: check.user.id, businessId: check.user.businessId, email: check.user.email, permissions: new Set(check.user.permissions) };
}

/** Imports are granted per source (Shopify, Meta Ads, ...), so what a role may touch depends on the file's source. */
export function assertCanImport(user: ApiUser, source: string): void {
  if (!canImportSource(user.permissions, source)) throw new ImportError(403, "Your role can't import files from this source.");
}

/** For routes that act on an existing import: it has to be this business's, and from a source the person may import. */
export async function assertImportAccess(user: ApiUser, importId: string): Promise<void> {
  const row = await db.import.findFirst({
    where: { id: importId, businessId: user.businessId },
    select: { dataSource: { select: { type: true } } },
  });
  if (!row) throw new ImportError(404, "That import doesn't exist.");
  assertCanImport(user, row.dataSource.type);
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
