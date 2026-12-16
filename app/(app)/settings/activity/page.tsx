import { History } from "lucide-react";
import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { FIELD } from "@/features/access/ui";
import { formatWhen } from "@/features/imports/format";
import { ACTIVITY_KINDS, activityPeople, listActivity, parseActivityFilter } from "@/lib/access/activity";
import { can } from "@/lib/access/current-user";
import { getBusiness } from "@/lib/business";
import { EXPORTS } from "@/lib/export/catalog";
import { formatInteger } from "@/lib/format";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

const PATH = "/settings/activity";

export default async function ActivityLogPage(props: PageProps<"/settings/activity">) {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;
  const params = await props.searchParams;
  const filter = parseActivityFilter(params);
  const business = await getBusiness(user.businessId);
  const [log, people] = await Promise.all([listActivity(user.businessId, filter, business.timezone), activityPeople(user.businessId)]);
  const appModule = findModule(PATH);

  const filtered = filter.kind !== "all" || filter.userId !== null || filter.range !== null || filter.q !== "";
  const link = (page: number) => {
    const next = new URLSearchParams();
    if (filter.kind !== "all") next.set("kind", filter.kind);
    if (filter.userId) next.set("person", filter.userId);
    if (filter.range) {
      next.set("from", filter.range.from);
      next.set("to", filter.range.to);
    }
    if (filter.q) next.set("q", filter.q);
    if (page > 1) next.set("page", String(page));
    const query = next.toString();
    return query ? `${PATH}?${query}` : PATH;
  };
  const exportQuery = filter.range ? `range=custom&from=${filter.range.from}&to=${filter.range.to}` : "";

  return (
    <>
      <PageHeader
        title="Activity log"
        description={appModule?.description}
        actions={<ExportMenu items={[{ id: "activity-log", title: EXPORTS["activity-log"].title, description: `${EXPORTS["activity-log"].description} ${filter.range ? "For the dates chosen." : "For the last 30 days unless you choose dates."}` }]} query={exportQuery} />}
      />

      <form method="get" action={PATH} aria-label="Filter the activity log" className="mb-5 grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
          What
          <select name="kind" defaultValue={filter.kind} className={FIELD}>
            {ACTIVITY_KINDS.map((kind) => (
              <option key={kind.key} value={kind.key}>
                {kind.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
          Who
          <select name="person" defaultValue={filter.userId ?? ""} className={FIELD}>
            <option value="">Anyone</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.email}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
          From
          <input type="date" name="from" defaultValue={filter.range?.from ?? ""} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
          To
          <input type="date" name="to" defaultValue={filter.range?.to ?? ""} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-ink-2">
          Search
          <input type="search" name="q" defaultValue={filter.q} placeholder="A word, an email, an id" className={FIELD} maxLength={80} />
        </label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-5">
          <Button type="submit" variant="primary">
            Filter
          </Button>
          {filtered && (
            <Link href={PATH} className={buttonClasses("ghost")}>
              Clear filters
            </Link>
          )}
          <p className="text-xs text-muted">Dates are days in {business.timezone}; both ends are needed.</p>
        </div>
      </form>

      {log.total === 0 ? (
        <EmptyState icon={History} title={filtered ? "Nothing matches" : "Nothing yet"} description={filtered ? "Try other filters, or clear them." : "Changes to accounts, settings and costs, and every import and download, show up here."} />
      ) : (
        <section aria-label="Activity" className="flex flex-col gap-3">
          <p className="text-sm text-ink-2">
            {formatInteger(log.total)} {log.total === 1 ? "entry" : "entries"}, newest first{log.pages > 1 ? `, page ${log.page} of ${log.pages}` : ""}.
          </p>
          {/* A table where there is room for one; on a phone each entry is a short card, so nothing has to scroll sideways. */}
          <div className="hidden sm:block">
            <DataTable
              caption="Activity log"
              rows={log.rows}
              rowKey={(row) => row.id}
              columns={[
                { key: "when", header: "When", render: (row) => <span className="whitespace-nowrap text-ink-2">{formatWhen(row.at.toISOString(), business.timezone)}</span> },
                { key: "who", header: "Who", render: (row) => <span className="font-medium">{row.who}</span> },
                {
                  key: "what",
                  header: "What happened",
                  render: (row) => (
                    <span className="block max-w-[34rem] whitespace-normal">
                      {row.text}
                      <code className="block text-xs text-muted">{row.action}</code>
                    </span>
                  ),
                },
              ]}
            />
          </div>
          <ul aria-label="Activity, as a list" className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface sm:hidden">
            {log.rows.map((row) => (
              <li key={row.id} className="px-3 py-2.5">
                <p className="text-sm">{row.text}</p>
                <p className="mt-0.5 text-xs text-ink-2">
                  {row.who} · {formatWhen(row.at.toISOString(), business.timezone)}
                </p>
              </li>
            ))}
          </ul>
          {log.pages > 1 && (
            <nav aria-label="Pages" className="flex items-center gap-2">
              {log.page > 1 && (
                <Link href={link(log.page - 1)} className={buttonClasses("secondary", "sm")}>
                  Newer
                </Link>
              )}
              {log.page < log.pages && (
                <Link href={link(log.page + 1)} className={buttonClasses("secondary", "sm")}>
                  Older
                </Link>
              )}
            </nav>
          )}
        </section>
      )}
    </>
  );
}
