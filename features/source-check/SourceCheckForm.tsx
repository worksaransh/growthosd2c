"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { recordShopifyCheckAction } from "@/app/(app)/data/source-check/actions";
import { Button } from "@/components/ui/Button";
import { FIELD } from "@/features/access/ui";
import type { CheckResult } from "@/lib/reconciliation/source-check";
import { ResultsTable } from "./ResultsTable";

type Props = { defaultFrom: string; defaultTo: string };

const BOXES = [
  { key: "orders", label: "Orders", help: "The Orders column." },
  { key: "totalSales", label: "Total sales", help: "The Total sales column." },
  { key: "shippingCharges", label: "Shipping charges", help: "The Shipping charges column." },
  { key: "taxes", label: "Taxes", help: "The Taxes column." },
  { key: "returns", label: "Returns", help: "The Returns column. Leave it 0 if there are none." },
] as const;

/** Where Shopify's own totals for a period are typed in, and what the dashboard says to them, straight away. */
export function SourceCheckForm({ defaultFrom, defaultTo }: Props) {
  const router = useRouter();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [values, setValues] = useState<Record<string, string>>({ returns: "0" });
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setResults(null);
    startTransition(async () => {
      const result = await recordShopifyCheckAction({ from, to, report: values, note });
      if (!result.ok) return setError(result.error);
      setResults(result.data.results);
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} aria-labelledby="check-title" className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div>
        <h2 id="check-title" className="text-base font-semibold">
          Compare with Shopify&apos;s report
        </h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-2">
          <li>In Shopify admin open Analytics, then Reports, then Sales over time. Pick the same first and last day as below, with no filters.</li>
          <li>Copy the totals of the five columns below. Use the columns as Shopify names them; amounts as shown (with or without the ₹).</li>
          <li>Press Compare. The dashboard works out the same figures from the orders it holds, and says which agree.</li>
        </ol>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          First day
          <input type="date" required value={from} onChange={(event) => setFrom(event.target.value)} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Last day
          <input type="date" required value={to} onChange={(event) => setTo(event.target.value)} className={FIELD} />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {BOXES.map((box) => (
          <label key={box.key} className="flex flex-col gap-1.5 text-sm font-medium">
            {box.label}
            <input type="text" inputMode="decimal" required value={values[box.key] ?? ""} onChange={(event) => setValues((now) => ({ ...now, [box.key]: event.target.value }))} className={FIELD} autoComplete="off" />
            <span className="text-xs font-normal text-ink-2">{box.help}</span>
          </label>
        ))}
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Note (optional)
        <input type="text" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} className={FIELD} placeholder="Anything worth remembering about this check" />
      </label>

      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}

      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Comparing…" : "Compare and save"}
        </Button>
      </div>

      {results && (
        <div aria-live="polite">
          <ResultsTable results={results} />
        </div>
      )}
    </form>
  );
}
