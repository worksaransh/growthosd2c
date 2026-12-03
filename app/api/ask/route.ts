import { recordAudit } from "@/lib/audit";
import { AiNotConfigured, askAboutBusiness, MAX_QUESTION_CHARS } from "@/lib/ai/ask";
import { toolsFor } from "@/lib/ai/tools";
import { getBusiness } from "@/lib/business";
import { db } from "@/lib/db";
import { todayInTimezone } from "@/lib/date-range";
import { ImportError } from "@/lib/imports/errors";
import { apiUser, assertSameOrigin, errorResponse, readJson } from "@/lib/imports/api";
import { allow } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Answers a question about the signed-in person's current brand, using only the figures their role may see. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await apiUser();
    if (!allow(`ask:${user.id}`, 20, 60_000)) throw new ImportError(429, "Too many questions. Wait a minute and try again.");
    const body = await readJson(request);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question) throw new ImportError(400, "Type a question first.");
    if (question.length > MAX_QUESTION_CHARS) throw new ImportError(400, `Keep the question under ${MAX_QUESTION_CHARS} characters.`);
    if (toolsFor(user.permissions).length === 0) throw new ImportError(403, "Your role can't see any figures the assistant could use.");

    const business = await getBusiness(user.businessId);
    const scope = { businessId: user.businessId, timeZone: business.timezone, permissions: user.permissions };
    const result = await askAboutBusiness(question, scope, { brand: business.name, today: todayInTimezone(business.timezone) });
    // The question itself isn't kept (it may name a customer); only that one was asked and what was looked up.
    await recordAudit(db, { userId: user.id, businessId: user.businessId, action: "ai.asked", entity: "ai", entityId: user.id, after: { lookups: result.lookups.map((l) => l.tool) } });
    return Response.json(result);
  } catch (error) {
    if (error instanceof AiNotConfigured) return Response.json({ error: error.message }, { status: 503 });
    return errorResponse(error);
  }
}
