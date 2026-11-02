import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { UsersPanel } from "@/features/access/UsersPanel";
import { listAccounts } from "@/lib/access/accounts";
import { can } from "@/lib/access/current-user";
import { listRoleRows } from "@/lib/access/roles";
import { getBusiness } from "@/lib/business";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

export default async function UsersPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;

  const [business, users, roles] = await Promise.all([getBusiness(user.businessId), listAccounts(user.businessId), listRoleRows()]);
  const appModule = findModule("/settings/users");

  return (
    <>
      <PageHeader title="Users" description={appModule?.description} />
      <UsersPanel
        users={users}
        roles={roles}
        viewer={{ id: user.id, roles: user.roles, permissions: user.permissions }}
        timeZone={business.timezone}
      />
    </>
  );
}
