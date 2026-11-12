"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { removeCostPeriodAction, setCostAction } from "@/app/(app)/profitability/cost-master/actions";
import { Button } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Notice } from "@/components/ui/Notice";
import { FIELD } from "@/features/access/ui";
import { resolveFrom, type FromChoice } from "@/lib/costs/applies-from";
import type { CostSeries } from "@/lib/costs/queries";
import { seriesKeyOf } from "@/lib/costs/series";
import { COST_BASELINE, COST_TYPES, costType, describeAmount, type AmountTypeKey, type CostRuleRow, type CostScopeKey, type CostTypeKey } from "@/lib/costs/types";
import { formatDate } from "@/lib/date-range";
import { FromPicker } from "./FromPicker";

const PILL = "inline-flex items-center rounded-full border border-line px-2 py-0.5 align-middle text-[11px] font-medium uppercase tracking-wide text-ink-2";

const scopeText = (series: Pick<CostSeries, "scope" | "scopeRef">): string =>
  series.scope === "global" ? "everything" : series.scope === "channel" ? `the ${series.scopeRef} channel` : `SKU ${series.scopeRef}`;

const fromText = (iso: string): string => (iso === COST_BASELINE ? "the start" : formatDate(iso));

function PeriodRow({ period, canEdit, onRemove }: { period: CostRuleRow; canEdit: boolean; onRemove: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
      <span>
        <span className="font-medium tabular-nums">{describeAmount(period)}</span>
        <span className="text-ink-2">
          {" "}
          from {fromText(period.effectiveFrom)}
          {period.effectiveTo ? ` to ${formatDate(period.effectiveTo)}` : ""}
        </span>
        {period.imported && <span className="ml-2 text-xs text-muted">from a products file</span>}
        {period.note && <span className="block text-xs text-muted">{period.note}</span>}
      </span>
      {canEdit && (
        <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, remove it" onConfirm={onRemove}>
          <Trash2 size={14} aria-hidden />
          Remove
          <span className="sr-only"> this period</span>
        </ConfirmButton>
      )}
    </li>
  );
}

type Props = { series: CostSeries[]; channels: string[]; today: string; canEdit: boolean };

/** Packaging, handling, payment-fee and shipping rules and the store-wide product cost, each with its history. */
export function CostRulesPanel({ series, channels, today, canEdit }: Props) {
  const [kind, setKind] = useState<CostTypeKey>("packaging");
  const [scope, setScope] = useState<CostScopeKey>("global");
  const [channel, setChannel] = useState("");
  const [amountType, setAmountType] = useState<AmountTypeKey>("fixed");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [from, setFrom] = useState<FromChoice>({ mode: "start", date: today });
  const [fromTouched, setFromTouched] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const info = costType(kind)!;
  // The grid above is where a SKU's own cost is set, so the choices here are store-wide or one channel.
  const scopes = info.scopes.filter((option): option is Exclude<CostScopeKey, "sku"> => option !== "sku");
  const effectiveScope = scopes.includes(scope as Exclude<CostScopeKey, "sku">) ? scope : scopes[0];
  const scopeRef = effectiveScope === "channel" ? channel.trim() : null;
  const existing = series.find((entry) => entry.key === seriesKeyOf({ costType: kind, scope: effectiveScope, scopeRef }));
  // A cost set for the first time covers all history; a change to one that exists starts today, unless the person chose otherwise.
  const shownFrom: FromChoice = fromTouched ? from : { mode: existing ? "today" : "start", date: today };

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await setCostAction({ costType: kind, scope: effectiveScope, scopeRef, amountType, value, effectiveFrom: resolveFrom(shownFrom, today), note });
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error });
        return;
      }
      setMessage({ tone: "success", text: result.data.changed ? "Saved." : "That is already the cost on that date, so nothing changed." });
      if (result.data.changed) {
        setValue("");
        setNote("");
        setFromTouched(false);
      }
    });
  }

  async function remove(id: string) {
    setMessage(null);
    const result = await removeCostPeriodAction(id);
    setMessage(result.ok ? { tone: "success", text: "Removed. Those days have no cost until you set one." } : { tone: "error", text: result.error });
  }

  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <form onSubmit={submit} aria-label="Set a cost" className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Cost
              <select
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value as CostTypeKey);
                  setFromTouched(false);
                }}
                className={FIELD}
              >
                {COST_TYPES.map((type) => (
                  <option key={type.key} value={type.key}>
                    {type.key === "cogs" ? "Product cost for SKUs that have none (estimate)" : type.label}
                  </option>
                ))}
              </select>
              <span className="text-xs font-normal text-ink-2">{info.help}</span>
            </label>

            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <label htmlFor="cost-scope">Applies to</label>
              <select
                id="cost-scope"
                value={effectiveScope}
                onChange={(event) => {
                  setScope(event.target.value as CostScopeKey);
                  setFromTouched(false);
                }}
                className={FIELD}
              >
                {scopes.map((option) => (
                  <option key={option} value={option}>
                    {option === "global" ? "Everything" : "One sales channel"}
                  </option>
                ))}
              </select>
              {effectiveScope === "channel" && (
                <>
                  <input
                    list="cost-channels"
                    aria-label="Sales channel"
                    value={channel}
                    onChange={(event) => {
                      setChannel(event.target.value);
                      setFromTouched(false);
                    }}
                    placeholder="The channel's name, as Shopify exports it"
                    className={FIELD}
                    maxLength={100}
                  />
                  <datalist id="cost-channels">
                    {channels.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </>
              )}
            </div>
          </div>

          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="font-medium">Amount</legend>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {(
                [
                  ["fixed", info.fixedLabel],
                  ["percentage", info.percentLabel],
                ] as const
              ).map(([choice, label]) => (
                <label key={choice} className="flex items-center gap-2">
                  <input type="radio" name="amount-type" checked={amountType === choice} onChange={() => setAmountType(choice)} className="size-4 accent-[var(--accent)]" />
                  {label}
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span aria-hidden className="text-ink-2">
                {amountType === "fixed" ? "₹" : "%"}
              </span>
              <input
                type="text"
                inputMode="decimal"
                aria-label={amountType === "fixed" ? "Amount in rupees" : "Percentage"}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder={amountType === "fixed" ? "12" : "2"}
                className={`${FIELD} w-32 text-right tabular-nums`}
              />
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <label htmlFor="cost-from">Applies from</label>
              <FromPicker
                id="cost-from"
                value={shownFrom}
                onChange={(next) => {
                  setFrom(next);
                  setFromTouched(true);
                }}
              />
              <span className="text-xs font-normal text-ink-2">
                {existing ? "This cost already has a history; a change from a date leaves earlier days as they were." : "The first time you set a cost, \"from the start\" covers every order, however old."}
              </span>
            </div>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              <span>
                Note <span className="font-normal text-muted">(optional)</span>
              </span>
              <input type="text" value={note} onChange={(event) => setNote(event.target.value)} className={FIELD} maxLength={300} placeholder="Where the number comes from" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={pending || value.trim() === "" || (effectiveScope === "channel" && channel.trim() === "")}>
              {pending ? "Saving…" : "Save cost"}
            </Button>
          </div>
        </form>
      )}

      {message && (
        <Notice tone={message.tone} live>
          {message.text}
        </Notice>
      )}

      {series.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-sm text-ink-2">
          No costs besides each SKU&apos;s own yet. Packaging, handling and fee rules you add show up here, and every margin says which of them it includes.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {series.map((entry) => {
            const info = costType(entry.costType);
            return (
              <li key={entry.key} className="rounded-lg border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold">
                      {entry.costType === "cogs" ? "Product cost for SKUs with none" : (info?.label ?? entry.costType)} <span className="font-normal text-ink-2">for {scopeText(entry)}</span>
                    </h3>
                    <p className="mt-0.5 text-sm">
                      {entry.current ? (
                        <>
                          <span className="font-medium tabular-nums">{describeAmount(entry.current)}</span>
                          <span className="text-ink-2"> now, since {fromText(entry.current.effectiveFrom)}</span>
                        </>
                      ) : (
                        <span className="text-ink-2">Not in force today.</span>
                      )}
                    </p>
                  </div>
                  {info?.use === "estimate" && <span className={PILL}>Estimate</span>}
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">
                    {entry.periods.length === 1 ? "1 period" : `${entry.periods.length} periods`}
                  </summary>
                  <ul className="mt-1 divide-y divide-line">
                    {entry.periods.map((period) => (
                      <PeriodRow key={period.id} period={period} canEdit={canEdit} onRemove={() => void remove(period.id)} />
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
