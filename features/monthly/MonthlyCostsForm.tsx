"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { saveMonthlyCostsAction } from "@/app/(app)/profitability/monthly-costs/actions";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { FIELD } from "@/features/access/ui";
import { MONTHLY_LINES, SECTION_TITLE, shareOf, type MonthlyLine } from "@/lib/costs/monthly-lines";

export type EnteredLine = { amount: number; invoiceTotal: number | null; sharePercent: number | null; invoiceRef: string | null };
type Draft = { amount: string; total: string; share: string; ref: string };
type Props = { month: string; entered: Record<string, EnteredLine>; /** What the ad platforms reported for the month, shown beside the ad lines. */ platform: { meta: number | null; google: number | null }; canEdit: boolean };

const SECTIONS = ["cogs", "shipment", "fulfilment", "gateway", "marketing", "fixed"] as const;
const text = (value: number | null): string => (value === null ? "" : String(value));

function startDrafts(entered: Record<string, EnteredLine>): Record<string, Draft> {
  const drafts: Record<string, Draft> = {};
  for (const line of MONTHLY_LINES) {
    const found = entered[line.key];
    drafts[line.key] = found
      ? { amount: found.invoiceTotal === null ? String(found.amount) : "", total: text(found.invoiceTotal), share: text(found.sharePercent), ref: found.invoiceRef ?? "" }
      : { amount: "", total: "", share: "", ref: "" };
  }
  return drafts;
}

/** The whole month's bills in one grid. Typing an amount sets the line; clearing it removes the line. */
export function MonthlyCostsForm({ month, entered, platform, canEdit }: Props) {
  const router = useRouter();
  const [drafts, setDrafts] = useState(() => startDrafts(entered));
  const [shared, setShared] = useState<Record<string, boolean>>(() => Object.fromEntries(MONTHLY_LINES.map((line) => [line.key, entered[line.key]?.invoiceTotal != null])));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (key: string, change: Partial<Draft>) => setDrafts((value) => ({ ...value, [key]: { ...value[key], ...change } }));

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(null);
    const entries = MONTHLY_LINES.map((line) => {
      const draft = drafts[line.key];
      return shared[line.key]
        ? { lineKey: line.key, invoiceTotal: draft.total, sharePercent: draft.share, invoiceRef: draft.ref }
        : { lineKey: line.key, amount: draft.amount, invoiceRef: draft.ref };
    });
    startTransition(async () => {
      const result = await saveMonthlyCostsAction({ month, entries });
      if (!result.ok) return setError(result.error);
      setDone(`Saved ${result.data.saved} line${result.data.saved === 1 ? "" : "s"}${result.data.removed ? ` and removed ${result.data.removed}` : ""}.`);
      router.refresh();
    });
  }

  function LineRow({ line }: { line: MonthlyLine }) {
    const draft = drafts[line.key];
    const isShared = shared[line.key];
    const worked = isShared && draft.total !== "" && draft.share !== "" && Number.isFinite(Number(draft.total.replace(/,/g, ""))) ? shareOf(Number(draft.total.replace(/,/g, "")), Number(draft.share)) : null;
    const reported = line.fromAds ? platform[line.fromAds] : null;
    const id = `line-${line.key}`;
    return (
      <div className="grid gap-2 border-b border-line py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
        <div className="min-w-0">
          <label htmlFor={id} className="text-sm font-medium">
            {line.label}
          </label>
          <p className="text-xs text-ink-2">{line.source}</p>
          {reported !== null && !draft.amount && !isShared && <p className="text-xs text-muted">The platform reported ₹{reported.toLocaleString("en-IN")} for this month, which the P&amp;L uses until a bill is entered.</p>}
          {canEdit && (
            <button
              type="button"
              onClick={() => setShared((value) => ({ ...value, [line.key]: !value[line.key] }))}
              className="mt-1 text-xs text-accent underline-offset-2 hover:underline"
              aria-pressed={isShared}
            >
              {isShared ? "Enter the amount directly" : "Shared with another brand?"}
            </button>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          {isShared ? (
            <div className="grid grid-cols-2 gap-2">
              <input id={id} aria-label={`${line.label}: invoice total`} placeholder="Invoice total" inputMode="decimal" disabled={!canEdit} value={draft.total} onChange={(event) => set(line.key, { total: event.target.value })} className={FIELD} />
              <input aria-label={`${line.label}: this brand's share in percent`} placeholder="This brand %" inputMode="decimal" disabled={!canEdit} value={draft.share} onChange={(event) => set(line.key, { share: event.target.value })} className={FIELD} />
              {worked !== null && <p className="col-span-2 text-xs text-ink-2">This brand&apos;s share: ₹{worked.toLocaleString("en-IN")}</p>}
            </div>
          ) : (
            <input id={id} placeholder="₹, ex-GST" inputMode="decimal" disabled={!canEdit} value={draft.amount} onChange={(event) => set(line.key, { amount: event.target.value })} className={FIELD} />
          )}
          <input aria-label={`${line.label}: invoice number`} placeholder="Invoice number (optional)" disabled={!canEdit} value={draft.ref} onChange={(event) => set(line.key, { ref: event.target.value })} className={FIELD} />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      {SECTIONS.map((section) => (
        <section key={section} aria-labelledby={`section-${section}`} className="rounded-lg border border-line bg-surface p-4">
          <h2 id={`section-${section}`} className="text-base font-semibold">
            {SECTION_TITLE[section]}
          </h2>
          <div className="mt-1">
            {MONTHLY_LINES.filter((line) => line.section === section).map((line) => (
              <LineRow key={line.key} line={line} />
            ))}
          </div>
        </section>
      ))}
      {error && <Notice tone="error">{error}</Notice>}
      {done && (
        <Notice tone="success" live>
          {done}
        </Notice>
      )}
      {canEdit && (
        <div className="sticky bottom-3 flex justify-end">
          <Button type="submit" variant="primary" disabled={pending} className="shadow-lg">
            {pending ? "Saving…" : "Save this month"}
          </Button>
        </div>
      )}
    </form>
  );
}
