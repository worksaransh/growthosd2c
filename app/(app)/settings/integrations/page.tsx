import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { formatWhen } from "@/features/imports/format";
import { can } from "@/lib/access/current-user";
import { getBusiness } from "@/lib/business";
import { formatInteger } from "@/lib/format";
import { findModule } from "@/lib/nav";
import { integrationStatus } from "@/lib/settings/integrations";
import { requireUser } from "@/lib/session";

export default async function IntegrationsPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;
  const [business, sources] = await Promise.all([getBusiness(user.businessId), integrationStatus(user.businessId)]);
  const appModule = findModule("/settings/integrations");

  return (
    <>
      <PageHeader title="Integrations" description={appModule?.description} />
      <div className="flex flex-col gap-6">
        <Notice title="Every source is a file you import, for now">
          Nothing here is connected to Shopify, Meta, Google, Prozo or PayU directly: you export a report from each and import it, and the Import Center keeps every file, can undo it exactly, and never loads the same file twice. A direct connection would need each platform&apos;s API access and somewhere safe to keep its credentials; until then no credential is asked for or stored.
        </Notice>

        <ul className="grid gap-4 lg:grid-cols-2">
          {sources.map((entry) => (
            <li key={entry.source.key} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold">{entry.source.label}</h2>
                  <p className="text-sm text-ink-2">{entry.source.blurb}</p>
                </div>
                <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">Manual import</span>
              </div>

              <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[9rem_1fr]">
                <dt className="text-ink-2">Files imported</dt>
                <dd>
                  {formatInteger(entry.imports)}
                  {entry.reports.length > 0 ? ` (${entry.reports.join(", ")})` : ""}
                </dd>
                <dt className="text-ink-2">Last import</dt>
                <dd>
                  {entry.last ? (
                    <>
                      <span className="font-medium">{entry.last.fileName}</span>, {formatWhen(entry.last.at.toISOString(), business.timezone)} by {entry.last.by}
                      <span className="block text-xs text-muted">
                        {formatInteger(entry.last.rows)} rows{entry.last.range ? `, covering ${entry.last.range.from} to ${entry.last.range.to}` : ""}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">Nothing imported yet</span>
                  )}
                </dd>
                <dt className="text-ink-2">Reports it reads</dt>
                <dd>{entry.readable.length > 0 ? entry.readable.join(", ") : <span className="text-muted">None yet</span>}</dd>
                {entry.storedOnly.length > 0 && (
                  <>
                    <dt className="text-ink-2">Stored only</dt>
                    <dd className="text-ink-2">{entry.storedOnly.join(", ")}. A file of one of these is kept as uploaded, but no screen uses it yet.</dd>
                  </>
                )}
                <dt className="text-ink-2">Direct connection</dt>
                <dd className="text-ink-2">Not built.</dd>
              </dl>

              <div className="flex flex-wrap gap-2">
                <Link href={`/data/import-center?source=${entry.source.key}`} className={buttonClasses("secondary", "sm")}>
                  Import a file
                </Link>
                <Link href="/data/import-history" className={buttonClasses("ghost", "sm")}>
                  Import History
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
