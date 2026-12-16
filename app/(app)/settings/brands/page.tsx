import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { BrandsPanel } from "@/features/brands/BrandsPanel";
import { listMyBrands } from "@/lib/access/brands";
import { can } from "@/lib/access/current-user";
import { isOwner } from "@/lib/access/permissions";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";
import { knownTimeZones } from "@/lib/settings/business-rules";

export default async function BrandsPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;
  const brands = await listMyBrands(user.id);
  const appModule = findModule("/settings/brands");

  return (
    <>
      <PageHeader title="Brands" description={appModule?.description} />
      <BrandsPanel brands={brands} activeId={user.businessId} canAdd={isOwner(user.roles)} timezones={knownTimeZones()} />
    </>
  );
}
