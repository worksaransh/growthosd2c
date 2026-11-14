import { UserPlus } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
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

  const [business, users, roles] = await Promise.all([getBusiness(user.businessId), listAccounts(user.businessId), listRoleRows(user.businessId)]);
  const appModule = findModule("/settings/users");

  return (
    <>
      <PageHeader
        title="Users"
        description={appModule?.description}
        actions={
          <Link href="/settings/team" className={buttonClasses("secondary")}>
            <UserPlus size={16} aria-hidden />
            Add several people
          </Link>
        }
      />
      <UsersPanel
        users={users}
        roles={roles}
        viewer={{ id: user.id, roles: user.roles, permissions: user.permissions }}
        timeZone={business.timezone}
      />
    </>
  );
}
