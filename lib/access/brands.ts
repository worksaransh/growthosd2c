// Adding a brand. A brand is a business of its own: its own data, team, costs, alerts, imports and connections. Whoever adds one becomes its
// Owner and is the only member until they add people. (Switching between brands is brand.ts and the cookie; who may open which brand is the
// memberships table.)
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { checkBusinessInput, type BusinessInput } from "@/lib/settings/business-rules";
import type { CurrentUser } from "./current-user";
import { AccessError } from "./errors";
import { isOwner } from "./permissions";

export const MAX_BRANDS_PER_PERSON = 25;

/** Makes a new, empty brand and makes the person asking its Owner. Only an Owner (of the brand they are in) may. */
export async function createBrand(actor: CurrentUser, input: BusinessInput): Promise<{ id: string; name: string }> {
  if (!isOwner(actor.roles)) throw new AccessError(403, "Only an Owner can add a brand.");
  const checked = checkBusinessInput(input);
  if (!checked.ok) throw new AccessError(400, checked.error);
  const { name, timezone, financialYearStart } = checked.value;

  if (actor.brands.length >= MAX_BRANDS_PER_PERSON) throw new AccessError(400, `You can belong to up to ${MAX_BRANDS_PER_PERSON} brands.`);
  if (actor.brands.some((brand) => brand.name.trim().toLowerCase() === name.toLowerCase())) {
    throw new AccessError(409, "You already have a brand with that name. Two brands with the same name can't be told apart in the switcher.");
  }

  return db.$transaction(async (tx) => {
    const owner = await tx.role.findFirst({ where: { name: "Owner", businessId: null }, select: { id: true } });
    if (!owner) throw new AccessError(500, "The built-in roles are missing. Run the seed (npm run db:seed) and try again.");
    const business = await tx.business.create({ data: { name, timezone, financialYearStart }, select: { id: true, name: true } });
    await tx.membership.create({ data: { userId: actor.id, businessId: business.id } });
    await tx.userRole.create({ data: { userId: actor.id, businessId: business.id, roleId: owner.id } });
    await recordAudit(tx, { userId: actor.id, businessId: business.id, action: "brand.created", entity: "business", entityId: business.id, after: { name, timezone } });
    return business;
  });
}

export type BrandRow = { id: string; name: string; timezone: string; /** The person's roles in it. */ roles: string[]; /** People switched on in it. */ members: number };

/** The brands a person can open, each with their roles in it, for the Brands screen. */
export async function listMyBrands(userId: string): Promise<BrandRow[]> {
  const [memberships, held] = await Promise.all([
    db.membership.findMany({
      where: { userId, isActive: true },
      orderBy: { createdAt: "asc" },
      select: { business: { select: { id: true, name: true, timezone: true, _count: { select: { memberships: { where: { isActive: true } } } } } } },
    }),
    db.userRole.findMany({ where: { userId }, select: { businessId: true, role: { select: { name: true } } } }),
  ]);
  return memberships.map(({ business }) => ({
    id: business.id,
    name: business.name,
    timezone: business.timezone,
    roles: held.filter((entry) => entry.businessId === business.id).map((entry) => entry.role.name).sort(),
    members: business._count.memberships,
  }));
}

