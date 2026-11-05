import { History } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { TwoStepPolicy } from "@/features/access/TwoStepPolicy";
import { formatWhen } from "@/features/imports/format";
import { can } from "@/lib/access/current-user";
import { isOwner } from "@/lib/access/permissions";
import { accessOverview } from "@/lib/access/overview";
import { getBusiness } from "@/lib/business";
import { formatInteger } from "@/lib/format";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

function StatCard({ label, value, detail, href, linkLabel }: { label: string; value: number; detail: string; href: string; linkLabel: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4">
      <h2 className="text-sm text-ink-2">{label}</h2>
      <p className="text-[1.75rem] font-semibold leading-9 tracking-tight">{formatInteger(value)}</p>
      <p className="text-xs text-muted">{detail}</p>
      <Link href={href} className="mt-2 text-sm font-medium underline-offset-2 hover:underline">
        {linkLabel}
      </Link>
    </div>
  );
}

export default async function AccessOverviewPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;

  const [business, overview] = await Promise.all([getBusiness(user.businessId), accessOverview(user.businessId)]);
  const { accounts, roles, activity, twoStepRequired } = overview;
  const appModule = findModule("/settings");

  return (
    <>
      <PageHeader title="Access overview" description={appModule?.description} />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Active accounts"
          value={accounts.active}
          detail={`${formatInteger(accounts.disabled)} disabled · ${formatInteger(accounts.onTemporaryPassword)} on a temporary password`}
          href="/settings/users"
          linkLabel="Manage users"
        />
        <StatCard
          label="Roles"
          value={roles.builtIn + roles.custom}
          detail={`${formatInteger(roles.builtIn)} built-in · ${formatInteger(roles.custom)} custom`}
          href="/settings/roles"
          linkLabel="See roles"
        />
        <StatCard
          label="Signed in this week"
          value={accounts.signedInLast7Days}
          detail={`of ${formatInteger(accounts.total)} account${accounts.total === 1 ? "" : "s"}, in the last 7 days`}
          href="/settings/users"
          linkLabel="See who"
        />
      </div>

      <TwoStepPolicy required={twoStepRequired} withTwoStep={accounts.withTwoStep} active={accounts.active} canChange={isOwner(user.roles)} />

      <section aria-labelledby="recent-activity" className="mt-8">
        <h2 id="recent-activity" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
          Recent activity
        </h2>
        {activity.length === 0 ? (
          <EmptyState icon={History} title="Nothing yet" description="Changes to accounts and roles, and imports finishing or being rolled back, show up here." />
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {activity.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <p className="text-sm">
                  <span className="font-medium">{entry.who}</span> <span className="text-ink-2">{entry.text}</span>
                </p>
                <p className="shrink-0 text-xs text-muted">{formatWhen(entry.at, business.timezone)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
