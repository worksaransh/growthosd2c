import { Construction } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { ScopeSummary } from "@/components/shell/ScopeSummary";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { permissionSet } from "@/lib/access/current-user";
import { importableSources } from "@/lib/access/permissions";
import { canOpen } from "@/lib/access/routes";
import { getBusiness } from "@/lib/business";
import { getCoverage } from "@/lib/coverage";
import { COMPARE_LABELS, parseFilters, resolveFilters, todayInTimezone } from "@/lib/date-range";
import { findGroupByPrefix, findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

/**
 * Every screen that doesn't have its own page yet lands here. As a screen is built it gets its own
 * route file, which takes precedence over this catch-all.
 */
export default async function ModulePage(props: PageProps<"/[...slug]">) {
  const { slug } = await props.params;
  const path = `/${slug.join("/")}`;

  const appModule = findModule(path);
  if (!appModule) {
    // A bare group prefix like /marketing goes to the group's first screen.
    const group = findGroupByPrefix(path);
    if (group) redirect(group.children[0].path);
    notFound();
  }

  const user = await requireUser();
  const granted = permissionSet(user);
  // The sidebar hides what a role can't open, but typing the address must not get around that.
  if (!canOpen(granted, appModule.path)) return <AccessDenied />;
  const [business, coverage, searchParams] = await Promise.all([
    getBusiness(user.businessId),
    getCoverage(user.businessId),
    props.searchParams,
  ]);
  const filters = parseFilters(searchParams);
  const scope = resolveFilters(filters, todayInTimezone(business.timezone), business.financialYearStart);

  return (
    <>
      <PageHeader title={appModule.title} description={appModule.description} />
      {!appModule.noFilters && (
        <ScopeSummary range={scope.range} compare={scope.compare} compareLabel={COMPARE_LABELS[filters.compare.preset]} />
      )}

      {appModule.tool ? (
        <EmptyState icon={Construction} title="Coming soon" description="This part of the app is still being built." />
      ) : (
        <>
          <ModuleEmptyState module={appModule} coverage={coverage} uploadSources={importableSources(granted)} />
          <p className="mt-4 text-xs text-muted">
            This screen is still being built. Exactly what it can show depends on the columns in your real exports, and
            Data Quality will report anything that turns out to be missing.
          </p>
        </>
      )}
    </>
  );
}
