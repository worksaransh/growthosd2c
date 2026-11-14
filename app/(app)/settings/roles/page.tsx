import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { RolesPanel } from "@/features/access/RolesPanel";
import { can } from "@/lib/access/current-user";
import { listRoleRows } from "@/lib/access/roles";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

export default async function RolesPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;

  const roles = await listRoleRows(user.businessId);
  const appModule = findModule("/settings/roles");

  return (
    <>
      <PageHeader title="Roles" description={appModule?.description} />
      <RolesPanel roles={roles} />
    </>
  );
}
