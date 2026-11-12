import { OpenAlert, ResolvedAlert, RuleCard } from "@/features/alerts/AlertCards";
import { RefreshWhenChanged } from "@/features/alerts/RefreshWhenChanged";
import { Notice } from "@/components/ui/Notice";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { formatWhen } from "@/features/imports/format";
import { can, permissionSet } from "@/lib/access/current-user";
import { hasAccess } from "@/lib/access/permissions";
import { evaluateAlerts, type Evaluation } from "@/lib/alerts/evaluate";
import { openAlerts, resolvedAlerts, visibleRules } from "@/lib/alerts/service";
import { getBusiness } from "@/lib/business";
import { EXPORTS } from "@/lib/export/catalog";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

export default async function AlertsPage() {
  const user = await requireUser();
  const granted = permissionSet(user);
  if (!hasAccess(granted, "view.alerts")) return <AccessDenied />;
  const business = await getBusiness(user.businessId);
  const appModule = findModule("/alerts");

  // Opening this screen checks every alert against the latest figures. If the check can't run, what was found last time is still shown.
  let evaluation: Evaluation | null = null;
  try {
    evaluation = await evaluateAlerts(user.businessId);
  } catch (error) {
    console.error("The alerts check failed:", error);
  }
  const [open, resolved] = await Promise.all([openAlerts(user.businessId, granted), resolvedAlerts(user.businessId, granted, 30)]);

  const rules = visibleRules(granted);
  const canManage = can(user, "manage.alerts");
  const resultsFor = (key: string) => evaluation?.results.filter((result) => result.rule.key === key) ?? [];
  const thresholdFor = (key: string) => resultsFor(key)[0]?.threshold ?? null;
  const anyThreshold = rules.some((rule) => thresholdFor(rule.key) !== null);

  return (
    <>
      <PageHeader
        title="Alerts"
        description={appModule?.description}
        actions={<ExportMenu items={(["alerts", "alert-rules"] as const).map((id) => ({ id, title: EXPORTS[id].title, description: EXPORTS[id].description }))} query="" />}
      />

      <RefreshWhenChanged changed={(evaluation?.changes ?? 0) > 0} />
      <div className="flex flex-col gap-8">
        {evaluation === null && (
          <Notice tone="error" title="The check couldn't run">
            The alerts below are as the last check left them. Try again in a minute; if it keeps failing, the database may be unreachable.
          </Notice>
        )}

        {evaluation !== null && !anyThreshold && (
          <Notice title="No thresholds are set yet">
            {canManage
              ? "Choose a threshold for any figure below and the app tells you here when it is crossed. Nothing is checked until you set one."
              : "Nothing is checked until someone who manages alerts (an Owner or an Admin) sets a threshold."}
          </Notice>
        )}

        {(open.length > 0 || anyThreshold) && (
          <section aria-label="Alerts that need attention">
            <h2 className="mb-2 text-sm font-semibold">Needs attention</h2>
            {open.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {open.map((alert) => (
                  <OpenAlert key={alert.id} alert={alert} timeZone={business.timezone} />
                ))}
              </ul>
            ) : (
              evaluation !== null &&
              anyThreshold && (
                <Notice tone="success" title="Nothing has crossed a threshold">
                  Every figure with a threshold is inside it, or can&apos;t be checked yet (each says which below). Last checked {formatWhen(evaluation.at.toISOString(), business.timezone)}.
                </Notice>
              )
            )}
          </section>
        )}

        {evaluation !== null && (
          <section aria-label="Thresholds">
            <h2 className="mb-2 text-sm font-semibold">Thresholds</h2>
            <ul className="grid gap-4 lg:grid-cols-2">
              {rules.map((rule) => (
                <RuleCard key={rule.key} rule={rule} results={resultsFor(rule.key)} threshold={thresholdFor(rule.key)} canManage={canManage && hasAccess(granted, rule.access)} />
              ))}
            </ul>
          </section>
        )}

        {resolved.length > 0 && (
          <section aria-label="Closed in the last 30 days">
            <h2 className="mb-2 text-sm font-semibold">Closed in the last 30 days</h2>
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {resolved.map((alert) => (
                <ResolvedAlert key={alert.id} alert={alert} timeZone={business.timezone} />
              ))}
            </ul>
          </section>
        )}

        <p className="max-w-3xl text-xs text-muted">
          Each alert looks at the latest days the imported files cover, not at today, so a week with no file is never mistaken for a week with no sales; the data-age alert is what says a file is old. An alert is never raised from a figure its own screen labels
          Partial or Missing. Checks run when a file is imported or rolled back, when a threshold changes, whenever this screen opens and, while the app&apos;s worker is running, every 15 minutes. An alert states what the figures are; it never guesses why.
        </p>
      </div>
    </>
  );
}
