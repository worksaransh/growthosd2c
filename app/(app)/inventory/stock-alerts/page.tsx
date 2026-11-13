import { ThresholdForm } from "@/features/alerts/ThresholdForm";
import { InventoryPage } from "@/features/inventory/InventoryPage";
import { StockAlertLists } from "@/features/inventory/StockViews";
import { formatWhen } from "@/features/imports/format";
import { can } from "@/lib/access/current-user";
import { thresholdsOf } from "@/lib/alerts/evaluate";
import { ruleByKey, thresholdText } from "@/lib/alerts/rules";
import { openAlerts } from "@/lib/alerts/service";
import { getBusiness } from "@/lib/business";
import { LOW_STOCK_KEY, OVERSTOCK_KEY } from "@/lib/inventory/data";
import Link from "next/link";

const LIMITS = [LOW_STOCK_KEY, OVERSTOCK_KEY] as const;

export default function StockAlertsPage(props: PageProps<"/inventory/stock-alerts">) {
  return (
    <InventoryPage
      path="/inventory/stock-alerts"
      searchParams={props.searchParams}
      exportIds={["sku-analysis"]}
      render={async (data, ctx) => {
        const canManage = can(ctx.user, "manage.alerts");
        const [thresholds, alerts, business] = await Promise.all([thresholdsOf(ctx.user.businessId), openAlerts(ctx.user.businessId, ctx.granted), getBusiness(ctx.user.businessId)]);
        const raised = alerts.filter((alert) => alert.rule.source === "inventory");
        return (
          <>
            <section aria-labelledby="limits-title" className="flex flex-col gap-3">
              <h2 id="limits-title" className="text-base font-semibold">
                Your limits
              </h2>
              <p className="text-sm text-ink-2">
                A limit does two things: it sorts SKUs into the lists below, and, once set, an alert is raised on the{" "}
                <Link href="/alerts" className="underline underline-offset-2">
                  Alerts
                </Link>{" "}
                screen whenever a SKU crosses it. Nothing alerts until you set one.
              </p>
              <ul className="grid gap-4 lg:grid-cols-2">
                {LIMITS.map((key) => {
                  const rule = ruleByKey(key)!;
                  const value = thresholds.get(key) ?? null;
                  return (
                    <li key={key} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
                      <div>
                        <h3 className="text-sm font-semibold">{rule.title}</h3>
                        <p className="mt-0.5 text-xs text-ink-2">{rule.help}</p>
                      </div>
                      {canManage ? (
                        <ThresholdForm ruleKey={rule.key} title={rule.title} initial={value === null ? "" : String(value)} unit={rule.unit} example={rule.example} />
                      ) : (
                        <p className="text-sm">
                          <span className="text-ink-2">Limit: </span>
                          {value === null ? <span className="text-ink-2">none set (the default sorts the lists)</span> : <span className="font-medium">{thresholdText(rule, value)}</span>}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
              {raised.length > 0 && (
                <ul aria-label="Stock alerts raised" className="flex flex-col gap-2">
                  {raised.map((alert) => (
                    <li key={alert.id} className="rounded-lg border border-l-[3px] border-line border-l-warning bg-surface px-4 py-3 text-sm">
                      <p>{alert.message}</p>
                      <p className="mt-0.5 text-xs text-ink-2">Raised {formatWhen(alert.triggeredAt.toISOString(), business.timezone)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <StockAlertLists data={data} />
          </>
        );
      }}
    />
  );
}
