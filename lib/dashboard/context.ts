import { permissionSet } from "@/lib/access/current-user";
import type { PermissionKey } from "@/lib/access/permissions";
import { canOpen } from "@/lib/access/routes";
import { getBusiness } from "@/lib/business";
import { filtersToSearchParams, parseFilters, resolveFilters, todayInTimezone } from "@/lib/date-range";
import { windowOf } from "@/lib/metrics/period";
import { requireUser } from "@/lib/session";

type SearchParams = Parameters<typeof parseFilters>[0];

/**
 * What every dashboard screen needs before it can start: who is looking, whether they may open this screen, the
 * business's timezone, and the date filters resolved to exact days and instants (this period and the one to compare with).
 * Returns null when the person's role can't open the screen, so the page can say so.
 */
export async function dashboardContext(path: string, searchParams: Promise<SearchParams>) {
  const user = await requireUser();
  const granted: ReadonlySet<PermissionKey> = permissionSet(user);
  if (!canOpen(granted, path)) return null;

  const [business, params] = await Promise.all([getBusiness(user.businessId), searchParams]);
  const filters = parseFilters(params);
  const scope = resolveFilters(filters, todayInTimezone(business.timezone), business.financialYearStart);
  const timeZone = business.timezone;
  return {
    user,
    granted,
    business,
    timeZone,
    filters,
    scope,
    current: windowOf(scope.range, timeZone),
    previous: windowOf(scope.compare, timeZone),
    /** The filters as a query string, to carry onto links and downloads. */
    query: filtersToSearchParams(filters).toString(),
  };
}

export type DashboardContext = NonNullable<Awaited<ReturnType<typeof dashboardContext>>>;

/**
 * What a data loader needs: whose figures, in which time zone, and which two periods. A screen's context has all of it, and so does a check
 * run with no screen at all (the alerts), which is why the loaders ask for this and not for the whole of a screen's context.
 */
export type MetricsContext = Pick<DashboardContext, "timeZone" | "scope" | "current" | "previous"> & { user: Pick<DashboardContext["user"], "businessId"> };
