"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { saveMonthlyPlansAction } from "@/app/(app)/profitability/monthly-plan/actions";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { FIELD } from "@/features/access/ui";
import { monthTitle } from "./MonthlyPnlTable";

export type PlanMonth = { month: string; orders: number | null; aov: number | null; marketingPercent: number | null };
type Draft = { orders: string; aov: string; marketing: string };

const text = (value: number | null): string => (value === null ? "" : String(value));

/** The plan for a run of months in one grid. A month with nothing typed has no plan. */
export function MonthlyPlanForm({ months, canEdit }: { months: PlanMonth[]; canEdit: boolean }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(months.map((m) => [m.month, { orders: text(m.orders), aov: text(m.aov), marketing: text(m.marketingPercent) }])));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const set = (month: string, change: Partial<Draft>) => setDrafts((value) => ({ ...value, [month]: { ...value[month], ...change } }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(null);
    const payload = months.map((m) => ({ month: m.month, orders: drafts[m.month].orders, aov: drafts[m.month].aov, marketingPercent: drafts[m.month].marketing }));
    startTransition(async () => {
      const result = await saveMonthlyPlansAction({ months: payload });
      if (!result.ok) return setError(result.error);
      setDone(`Saved ${result.data.saved} month${result.data.saved === 1 ? "" : "s"}${result.data.removed ? ` and cleared ${result.data.removed}` : ""}.`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[560px] border-collapse text-sm tabular-nums">
          <caption className="sr-only">Planned orders, average order value and marketing share for each month</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="px-3 py-2 font-medium">
                Month
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Orders
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Average order value (₹, ex-GST)
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Marketing, % of revenue (optional)
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Planned gross order value
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const draft = drafts[m.month];
              const orders = Number(draft.orders.replace(/,/g, ""));
              const aov = Number(draft.aov.replace(/[,₹\s]/g, ""));
              const total = draft.orders !== "" && draft.aov !== "" && Number.isFinite(orders) && Number.isFinite(aov) ? Math.round(orders * aov) : null;
              return (
                <tr key={m.month} className="border-b border-line last:border-0">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    {monthTitle(m.month)}
                  </th>
                  <td className="px-3 py-1.5">
                    <input aria-label={`${monthTitle(m.month)}: planned orders`} inputMode="numeric" disabled={!canEdit} value={draft.orders} onChange={(event) => set(m.month, { orders: event.target.value })} className={FIELD} />
                  </td>
                  <td className="px-3 py-1.5">
                    <input aria-label={`${monthTitle(m.month)}: planned average order value`} inputMode="decimal" disabled={!canEdit} value={draft.aov} onChange={(event) => set(m.month, { aov: event.target.value })} className={FIELD} />
                  </td>
                  <td className="px-3 py-1.5">
                    <input aria-label={`${monthTitle(m.month)}: planned marketing percent of revenue`} inputMode="decimal" disabled={!canEdit} value={draft.marketing} onChange={(event) => set(m.month, { marketing: event.target.value })} className={FIELD} />
                  </td>
                  <td className="px-3 py-2 text-right text-ink-2">{total === null ? "—" : `₹${total.toLocaleString("en-IN")}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {done && (
        <Notice tone="success" live>
          {done}
        </Notice>
      )}
      {canEdit && (
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : "Save the plan"}
          </Button>
        </div>
      )}
    </form>
  );
}
