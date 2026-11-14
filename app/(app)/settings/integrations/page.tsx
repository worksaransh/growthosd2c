import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { formatWhen } from "@/features/imports/format";
import { can } from "@/lib/access/current-user";
import { getBusiness } from "@/lib/business";
import { formatInteger } from "@/lib/format";
import { listConnections } from "@/lib/connections/service";
import { findModule } from "@/lib/nav";
import { integrationStatus } from "@/lib/settings/integrations";
import { requireUser } from "@/lib/session";

type Connections = Awaited<ReturnType<typeof listConnections>>;

/** The label on a platform's card: how its data reaches the app right now. */
function modeOf(connections: Connections, source: string): string {
  const mine = connections.filter((row) => row.source === source);
  if (mine.some((row) => row.syncs && row.autoSync)) return "Read automatically";
  if (mine.length > 0) return "Key saved";
  return "Manual import";
}

function directText(connections: Connections, source: string): string {
  const mine = connections.filter((row) => row.source === source);
  if (mine.length === 0) return "No key saved. Add one on the Connections screen where the platform is supported.";
  return mine.map((row) => `${row.accountRef}: ${!row.syncs ? "key saved, not read yet" : row.status === "ok" ? "working" : row.status === "failing" ? "needs a look" : "not read yet"}`).join("; ");
}

export default async function IntegrationsPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;
  const [business, sources, connections] = await Promise.all([getBusiness(user.businessId), integrationStatus(user.businessId), listConnections(user.businessId)]);
  const appModule = findModule("/settings/integrations");

  return (
    <>
      <PageHeader title="Integrations" description={appModule?.description} />
      <div className="flex flex-col gap-6">
        <Notice title="Two ways in: a file you import, or a key the app reads by itself">
          A file is always possible: export a report from the platform and import it; the Import Center keeps every file, can undo it exactly, and never loads the same file twice. For Shopify and Meta Ads you can also save a read-only key on the{" "}
          <Link href="/settings/connections" className="font-medium underline underline-offset-2">
            Connections
          </Link>{" "}
          screen and the app reads it by itself, through the same checks and history. Google Ads, PayU and Prozo keys can be saved there too, but those platforms are still imported as files.
        </Notice>

        <ul className="grid gap-4 lg:grid-cols-2">
          {sources.map((entry) => (
            <li key={entry.source.key} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold">{entry.source.label}</h2>
                  <p className="text-sm text-ink-2">{entry.source.blurb}</p>
                </div>
                <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">{modeOf(connections, entry.source.key)}</span>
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
                <dd className="text-ink-2">{directText(connections, entry.source.key)}</dd>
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
