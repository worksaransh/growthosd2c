import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { getBusiness } from "@/lib/business";
import { formatInteger } from "@/lib/format";
import { CHECK_AREAS, importQuality, qualityChecks, type QualityCheck } from "@/lib/metrics/data-quality";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";
import { DatabaseZap } from "lucide-react";

const PATH = "/data/data-quality";

function CheckCard({ check }: { check: QualityCheck }) {
  const passed = check.count === 0;
  const Icon = passed ? CircleCheck : TriangleAlert;
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start gap-2.5">
        <Icon size={18} aria-hidden className={`mt-0.5 shrink-0 ${passed ? "text-good" : "text-warning"}`} />
        <div className="min-w-0">
          <h3 className="font-medium">
            {check.title}
            <span className="sr-only">{passed ? ": passed" : ": needs attention"}</span>
          </h3>
          <p className="text-sm text-ink-2">{check.what}</p>
        </div>
      </div>
      {!passed && (
        <div className="ml-7 flex flex-col gap-1.5 text-sm">
          <p>
            <span className="font-medium">Why it matters: </span>
            <span className="text-ink-2">{check.why}</span>
          </p>
          <p>
            <span className="font-medium">What to do: </span>
            <span className="text-ink-2">{check.fix}</span>
          </p>
          {check.examples.length > 0 && (
            <p className="text-xs text-muted">
              For example: {check.examples.join(", ")}
              {check.count > check.examples.length ? ` and ${formatInteger(check.count - check.examples.length)} more` : ""}.
            </p>
          )}
          {check.link && (
            <p>
              <Link href={check.link.href} className="text-sm underline">
                {check.link.label}
              </Link>
            </p>
          )}
        </div>
      )}
    </li>
  );
}

const day = (value: Date) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(value);

export default async function DataQualityPage() {
  const user = await requireUser();
  if (!canOpen(permissionSet(user), PATH)) return <AccessDenied />;
  const business = await getBusiness(user.businessId);
  const [checks, imports] = await Promise.all([qualityChecks(user.businessId, business.timezone), importQuality(user.businessId)]);
  const appModule = findModule(PATH);

  if (checks.length === 0 && imports.length === 0) {
    return (
      <>
        <PageHeader title="Data Quality" description={appModule?.description} />
        <EmptyState icon={DatabaseZap} title="Nothing to check yet" description="Import a Shopify orders file, and the other reports you have, and every check shows here." />
      </>
    );
  }

  const failing = checks.filter((check) => check.count > 0);
  return (
    <>
      <PageHeader title="Data Quality" description={appModule?.description} />
      <div className="flex flex-col gap-8">
        <Notice tone={failing.length === 0 ? "success" : "warning"} title={failing.length === 0 ? `All ${checks.length} checks pass` : `${failing.length} of ${checks.length} checks need attention`}>
          Each check looks at everything imported, not just the period you are viewing elsewhere. A check that passes is shown too: knowing it passed is part of knowing the data. Nothing is changed or deleted from here.
        </Notice>

        {CHECK_AREAS.map((area) => {
          const inArea = checks.filter((check) => check.area === area);
          if (inArea.length === 0) return null;
          return (
            <section key={area} aria-labelledby={`area-${area}`} className="flex flex-col gap-3">
              <h2 id={`area-${area}`} className="text-base font-semibold">
                {area}
              </h2>
              <ul className="grid gap-3 lg:grid-cols-2">
                {[...inArea].sort((a, b) => Number(b.count > 0) - Number(a.count > 0)).map((check) => (
                  <CheckCard key={check.key} check={check} />
                ))}
              </ul>
            </section>
          );
        })}

        {imports.length > 0 && (
          <section aria-labelledby="imports-title" className="flex flex-col gap-3">
            <div>
              <h2 id="imports-title" className="text-base font-semibold">
                What each import found
              </h2>
              <p className="text-sm text-ink-2">
                Rows a file could not give: rejected for a reason, repeated within the file, or warned about. The latest imports first; <Link href="/data/import-history" className="underline">Import History</Link> has every file and its rejected-rows download.
              </p>
            </div>
            <DataTable
              caption="Imports and the problems their review found"
              rows={imports}
              rowKey={(row) => row.id}
              columns={[
                {
                  key: "file",
                  header: "File",
                  render: (row) => (
                    <span>
                      <span className="font-medium">{row.fileName}</span>
                      <span className="block text-xs text-muted">
                        {row.source}, {row.report}, {day(row.at)}
                      </span>
                    </span>
                  ),
                },
                { key: "rows", header: "Rows", align: "right", render: (row) => formatInteger(row.totalRows) },
                { key: "rejected", header: "Rejected", align: "right", render: (row) => formatInteger(row.rejected) },
                { key: "duplicates", header: "Repeated", align: "right", hideOnNarrow: true, render: (row) => formatInteger(row.duplicates) },
                { key: "warnings", header: "Warned", align: "right", hideOnNarrow: true, render: (row) => formatInteger(row.warnings) },
                {
                  key: "issues",
                  header: "Main problems",
                  render: (row) =>
                    row.issues.length === 0 ? (
                      <span className="text-muted">{row.status === "rolled_back" ? "Rolled back" : "None"}</span>
                    ) : (
                      <ul className="flex flex-col gap-0.5 text-xs text-ink-2">
                        {row.issues.map((issue) => (
                          <li key={issue.message}>
                            {formatInteger(issue.count)} × {issue.message}
                          </li>
                        ))}
                      </ul>
                    ),
                },
              ]}
            />
          </section>
        )}
      </div>
    </>
  );
}
