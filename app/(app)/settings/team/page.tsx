import { headers } from "next/headers";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { TeamSetup } from "@/features/access/TeamSetup";
import { listAccounts } from "@/lib/access/accounts";
import { can } from "@/lib/access/current-user";
import { isOwner } from "@/lib/access/permissions";
import { listRoleRows } from "@/lib/access/roles";
import { originFrom } from "@/lib/access/team-batch";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

export default async function TeamSetupPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;

  const [roles, users, requestHeaders] = await Promise.all([listRoleRows(user.businessId), listAccounts(user.businessId), headers()]);
  const origin = originFrom(requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"), requestHeaders.get("x-forwarded-proto"));
  const appModule = findModule("/settings/team");

  return (
    <>
      <PageHeader title="Team setup" description={appModule?.description} />
      <TeamSetup roles={roles} canGiveOwner={isOwner(user.roles)} origin={origin} />

      <section aria-labelledby="already-set-up" className="mt-8">
        <h2 id="already-set-up" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
          Already set up ({users.length})
        </h2>
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {users.map((account) => (
            <li key={account.id} className="flex flex-col gap-0.5 px-4 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
              <p className="min-w-0">
                <span className="font-medium">{account.name || account.email}</span>
                {account.name && <span className="text-ink-2"> · {account.email}</span>}
              </p>
              <p className="shrink-0 text-xs text-muted">
                {account.roles.length > 0 ? account.roles.join(", ") : "No roles"}
                {!account.isActive ? " · disabled" : account.mustChangePassword ? " · on a temporary password" : ""}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-ink-2">
          <Link href="/settings/users" className="font-medium text-ink underline underline-offset-2">
            Users
          </Link>{" "}
          is where you change someone&apos;s roles, reset a password or turn an account off.
        </p>
      </section>
    </>
  );
}
