// Adding several people at once. Each person goes through the same `createAccount` as the one-at-a-time form, so every rule
// is the same here: who may give which role, the temporary password that has to be changed, the audit trail. This only adds
// a batch limit and a result per person, and one person failing never stops the others.
import { db } from "@/lib/db";
import { createAccount } from "./accounts";
import { rolesOfBrand } from "./brand";
import { actorOf, type CurrentUser } from "./current-user";
import { AccessError } from "./errors";
import { canManageAccounts } from "./rules";
import { MAX_TEAM_BATCH, checkTeamRows, type TeamPerson } from "./team-batch";
import type { TeamResult } from "./types";

/**
 * Creates an account for each person, one after another, and says how each went (in the order given). The temporary passwords
 * come back once and are never stored. Someone listed twice, or with an unknown role, is refused here without being created;
 * someone whose email is already taken, or whose role this person may not hand out, is refused by `createAccount`.
 */
export async function createTeam(actor: CurrentUser, people: TeamPerson[]): Promise<TeamResult[]> {
  const allowed = canManageAccounts(actorOf(actor));
  if (!allowed.ok) throw new AccessError(403, allowed.reason);
  if (people.length === 0) throw new AccessError(400, "Add at least one person.");
  if (people.length > MAX_TEAM_BATCH) throw new AccessError(400, `Add up to ${MAX_TEAM_BATCH} people at a time.`);

  const roleNames = (await db.role.findMany({ where: rolesOfBrand(actor.businessId), select: { name: true } })).map((role) => role.name);
  const problems = checkTeamRows(people, roleNames);

  const results: TeamResult[] = [];
  for (const [index, person] of people.entries()) {
    const problem = problems[index];
    if (problem) {
      results.push({ ok: false, error: problem });
      continue;
    }
    try {
      results.push({ ok: true, account: await createAccount(actor, person) });
    } catch (error) {
      // Report it against this person and carry on: throwing now would lose the passwords of the accounts already made.
      if (!(error instanceof AccessError)) console.error(error);
      results.push({ ok: false, error: error instanceof AccessError ? error.message : "Something went wrong on our side. Please try again." });
    }
  }
  return results;
}
