import { CircleCheck, CircleMinus, CircleX, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { ThresholdForm } from "@/features/alerts/ThresholdForm";
import { formatWhen } from "@/features/imports/format";
import type { RuleResult, RuleState } from "@/lib/alerts/evaluate";
import { isTrusted } from "@/lib/alerts/measure";
import { amountText, figureText, thresholdText, type RuleDef, type Severity } from "@/lib/alerts/rules";
import type { AlertRow } from "@/lib/alerts/service";
import { isDataStatus } from "@/lib/data-status";
import { formatDate, formatRange } from "@/lib/date-range";
import { findModule } from "@/lib/nav";

const SEVERITY: Record<Severity, { label: string; icon: typeof Info; iconClass: string; edge: string }> = {
  critical: { label: "Critical", icon: CircleX, iconClass: "text-critical", edge: "border-l-critical" },
  warning: { label: "Warning", icon: TriangleAlert, iconClass: "text-warning", edge: "border-l-warning" },
  info: { label: "Info", icon: Info, iconClass: "text-ink-2", edge: "border-l-line-strong" },
};

/** An alert that is open: what crossed, over which days, since when, and where to look. */
export function OpenAlert({ alert, timeZone }: { alert: AlertRow; timeZone: string }) {
  const tone = SEVERITY[alert.severity];
  const Icon = tone.icon;
  const screen = findModule(alert.rule.href)?.title;
  return (
    <li className={`flex flex-col gap-2.5 rounded-lg border border-l-[3px] border-line ${tone.edge} bg-surface p-4`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5 font-medium uppercase tracking-wide">
          <Icon size={14} aria-hidden className={tone.iconClass} />
          {tone.label}
        </span>
        {alert.about && <span className="font-medium text-ink">{alert.about}</span>}
        <span>Since {formatWhen(alert.triggeredAt.toISOString(), timeZone)}</span>
      </div>
      <p className="text-sm">{alert.message}</p>
      <div className="flex flex-wrap items-center gap-2">
        {alert.status && isDataStatus(alert.status) && <DataStatusBadge status={alert.status} />}
        <Link href={alert.rule.href} className={buttonClasses("secondary", "sm")}>
          {screen ? `Open ${screen}` : "Open the screen"}
        </Link>
      </div>
    </li>
  );
}

/** An alert that has closed, and what closed it. */
export function ResolvedAlert({ alert, timeZone }: { alert: AlertRow; timeZone: string }) {
  return (
    <li className="flex flex-col gap-0.5 px-4 py-3 text-sm">
      <p>{alert.message}</p>
      <p className="text-xs text-ink-2">
        Raised {formatWhen(alert.triggeredAt.toISOString(), timeZone)}; closed {alert.resolvedAt ? formatWhen(alert.resolvedAt.toISOString(), timeZone) : ""}. {alert.resolvedReason}
      </p>
    </li>
  );
}

const STATE: Record<RuleState, { label: string; icon: typeof Info; iconClass: string }> = {
  crossed: { label: "Crossed", icon: TriangleAlert, iconClass: "text-warning" },
  ok: { label: "Within threshold", icon: CircleCheck, iconClass: "text-good" },
  unchecked: { label: "Not checked", icon: CircleMinus, iconClass: "text-muted" },
  off: { label: "No threshold", icon: CircleMinus, iconClass: "text-muted" },
};

function StatePill({ state }: { state: RuleState }) {
  const { label, icon: Icon, iconClass } = STATE[state];
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">
      <Icon size={12} aria-hidden className={iconClass} />
      {label}
    </span>
  );
}

const MINUS = String.fromCharCode(0x2212);

/** The figure a rule watches, as the latest check found it: its value, the days it covers, how far to trust it and what it moved by; and why it wasn't checked, when it wasn't. */
function figureLine(rule: RuleDef, result: RuleResult): ReactNode {
  const { measured } = result;
  const trusted = isTrusted(measured);
  const why = result.state === "unchecked" ? `Not checked: ${result.note ?? measured.reason ?? "no figure yet."}` : !trusted ? `No figure yet: ${measured.reason ?? "nothing is imported for it."}` : null;
  const change = trusted && measured.value !== null && measured.previous !== null && measured.previous > 0 ? ((measured.value - measured.previous) / measured.previous) * 100 : null;
  return (
    <>
      {trusted && measured.value !== null && (
        <>
          <span className="font-medium">{figureText(rule, measured.value)}</span>
          <span className="text-ink-2">{measured.window ? `for ${formatRange(measured.window)}` : ""}</span>
          {change !== null && (rule.bound === "falls_by" || rule.bound === "rises_by") && (
            <span className="text-ink-2">
              ({change >= 0 ? "+" : MINUS}
              {Math.abs(change).toFixed(1)}% on the {rule.days} days before)
            </span>
          )}
          <DataStatusBadge status={measured.status} />
        </>
      )}
      {why && <span className="text-ink-2">{why}</span>}
    </>
  );
}

type RuleCardProps = {
  rule: RuleDef;
  results: RuleResult[];
  threshold: number | null;
  canManage: boolean;
};

/** One alert's row: what it watches, the figure now, where the threshold is and whether it has been crossed. */
export function RuleCard({ rule, results, threshold, canManage }: RuleCardProps) {
  const several = results.length > 1;
  const anyCrossed = results.some((result) => result.state === "crossed");
  const summary: RuleState = threshold === null ? "off" : anyCrossed ? "crossed" : results.every((result) => result.state === "unchecked") ? "unchecked" : "ok";
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{rule.title}</h3>
          <p className="mt-0.5 text-xs text-ink-2">{rule.help}</p>
        </div>
        <StatePill state={summary} />
      </div>

      {several ? (
        <ul className="flex flex-col gap-2 text-sm">
          {results.map((result) => (
            <li key={result.entityRef ?? "all"} className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="font-medium">{result.entityLabel}</span>
                <span className="text-ink-2">
                  {result.measured.value === null || !result.measured.window
                    ? ": nothing imported"
                    : `: latest day ${formatDate(result.measured.window.to)}, ${amountText(rule, result.measured.value)} ago`}
                </span>
              </span>
              {result.state !== "off" && <StatePill state={result.state} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="text-ink-2">Latest figure:</span>
          {figureLine(rule, results[0])}
        </p>
      )}

      <div className="flex flex-col gap-1.5 text-sm">
        {canManage ? (
          <ThresholdForm ruleKey={rule.key} title={rule.title} initial={threshold === null ? "" : String(threshold)} unit={rule.unit} example={rule.example} />
        ) : (
          <p>
            <span className="text-ink-2">Threshold: </span>
            {threshold === null ? <span className="text-ink-2">none set</span> : <span className="font-medium">{thresholdText(rule, threshold)}</span>}
          </p>
        )}
        {threshold !== null && canManage && <p className="text-xs text-ink-2">Alerts when the figure is {thresholdText(rule, threshold)}.</p>}
      </div>
    </li>
  );
}
