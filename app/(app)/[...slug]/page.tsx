import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { ComingSoon } from "@/features/modules/ComingSoon";
import { permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { getCoverage } from "@/lib/coverage";
import { sourcesWithImporter } from "@/lib/imports/registry";
import { findGroupByPrefix, findModule } from "@/lib/nav";
import { sourcesOf } from "@/lib/requirements";
import { requireUser } from "@/lib/session";

/**
 * Every planned screen that doesn't have its own page yet lands here and says "Coming soon" (the navigation marks it
 * "Soon"). As a screen is built it gets its own route file, which takes precedence over this catch-all, and loses its
 * `soon` flag in `lib/nav.ts`: a test keeps the two in step.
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
  const coverage = await getCoverage(user.businessId);
  const withImporter = sourcesWithImporter();

  return (
    <>
      <PageHeader title={appModule.title} description={appModule.description} />
      <ComingSoon
        module={appModule}
        coverage={coverage}
        storedOnly={sourcesOf(appModule).filter((source) => !withImporter.has(source))}
        canUpload={canOpen(granted, "/data/import-center")}
      />
    </>
  );
}
