"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { deleteExpenseAction, saveExpenseAction } from "@/app/(app)/profitability/cost-master/actions";
import { Button } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Notice } from "@/components/ui/Notice";
import { FIELD } from "@/features/access/ui";
import type { ExpenseRow } from "@/lib/costs/types";
import { formatDate } from "@/lib/date-range";
import { formatInrPrecise } from "@/lib/format";

const SUGGESTIONS = ["Rent", "Salaries", "Software and tools", "Utilities", "Accounting and legal", "Photography and content", "Office supplies", "Other"];

type Draft = {
  id: string | null;
  category: string;
  amount: string;
  recurrence: "once" | "monthly";
  date: string;
  endDate: string;
  isFixed: boolean;
  note: string;
};

const blank = (today: string): Draft => ({ id: null, category: "", amount: "", recurrence: "monthly", date: today, endDate: "", isFixed: true, note: "" });

const fromRow = (row: ExpenseRow): Draft => ({
  id: row.id,
  category: row.category,
  amount: String(row.amount),
  recurrence: row.recurrence,
  date: row.date,
  endDate: row.endDate ?? "",
  isFixed: row.isFixed,
  note: row.note ?? "",
});

const when = (row: ExpenseRow): string =>
  row.recurrence === "monthly" ? `Every month from ${formatDate(row.date)}${row.endDate ? ` to ${formatDate(row.endDate)}` : ""}` : `Once, on ${formatDate(row.date)}`;

type Props = { expenses: ExpenseRow[]; today: string; canEdit: boolean; /** Just the form, with no list or empty-state text (for the side panel on the P&L). */ compact?: boolean };

/** Rent, salaries and the rest: what the business spends that doesn't grow with each order. The P&L takes these off contribution. */
export function ExpensesPanel({ expenses, today, canEdit, compact = false }: Props) {
  const [draft, setDraft] = useState<Draft | null>(compact ? blank(today) : null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setMessage(null);
    startTransition(async () => {
      const result = await saveExpenseAction(draft.id, {
        category: draft.category,
        amount: draft.amount,
        date: draft.date,
        recurrence: draft.recurrence,
        endDate: draft.recurrence === "monthly" ? draft.endDate : "",
        isFixed: draft.isFixed,
        note: draft.note,
      });
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error });
        return;
      }
      setMessage({ tone: "success", text: draft.id ? "Saved." : "Added." });
      setDraft(compact ? blank(today) : null);
    });
  }

  async function remove(id: string) {
    setMessage(null);
    const result = await deleteExpenseAction(id);
    setMessage(result.ok ? { tone: "success", text: "Removed." } : { tone: "error", text: result.error });
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current));

  return (
    <div className="flex flex-col gap-4">
      {canEdit && !draft && !compact && (
        <div>
          <Button variant="primary" onClick={() => setDraft(blank(today))}>
            Add an expense
          </Button>
        </div>
      )}

      {draft && (
        <form onSubmit={submit} aria-label={draft.id ? "Edit expense" : "Add an expense"} className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              What it is for
              <input list="expense-names" value={draft.category} onChange={(event) => set("category", event.target.value)} className={FIELD} maxLength={80} placeholder="Rent" />
              <datalist id="expense-names">
                {SUGGESTIONS.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {draft.recurrence === "monthly" ? "Amount per month" : "Amount"}
              <div className="flex items-center gap-2">
                <span aria-hidden className="text-ink-2">
                  ₹
                </span>
                <input type="text" inputMode="decimal" value={draft.amount} onChange={(event) => set("amount", event.target.value)} className={`${FIELD} text-right tabular-nums`} placeholder="45000" />
              </div>
            </label>
          </div>

          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <legend className="mb-1 font-medium">How often</legend>
            {(
              [
                ["monthly", "Every month (rent, salaries, subscriptions)"],
                ["once", "Once"],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="expense-recurrence" checked={draft.recurrence === value} onChange={() => set("recurrence", value)} className="size-4 accent-[var(--accent)]" />
                {label}
              </label>
            ))}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {draft.recurrence === "monthly" ? "From" : "On"}
              <input type="date" value={draft.date} onChange={(event) => set("date", event.target.value)} className={FIELD} />
            </label>
            {draft.recurrence === "monthly" && (
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                <span>
                  Until <span className="font-normal text-muted">(leave empty while it goes on)</span>
                </span>
                <input type="date" value={draft.endDate} onChange={(event) => set("endDate", event.target.value)} className={FIELD} />
              </label>
            )}
          </div>

          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <legend className="mb-1 font-medium">Kind</legend>
            {(
              [
                [true, "Fixed overhead (rent, salaries, software)"],
                [false, "Other (a one-off or occasional cost)"],
              ] as const
            ).map(([value, label]) => (
              <label key={String(value)} className="flex items-center gap-2">
                <input type="radio" name="expense-kind" checked={draft.isFixed === value} onChange={() => set("isFixed", value)} className="size-4 accent-[var(--accent)]" />
                {label}
              </label>
            ))}
          </fieldset>

          <label className="flex flex-col gap-1.5 text-sm font-medium">
            <span>
              Note <span className="font-normal text-muted">(optional)</span>
            </span>
            <input type="text" value={draft.note} onChange={(event) => set("note", event.target.value)} className={FIELD} maxLength={300} />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={pending || draft.category.trim() === "" || draft.amount.trim() === ""}>
              {pending ? "Saving…" : draft.id ? "Save changes" : "Add expense"}
            </Button>
            <Button variant="ghost" onClick={() => setDraft(compact ? blank(today) : null)} disabled={pending}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {message && (
        <Notice tone={message.tone} live>
          {message.text}
        </Notice>
      )}

      {compact ? null : expenses.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-sm text-ink-2">
          No expenses entered. Until some are, the P&amp;L stops at contribution and says operating profit can&apos;t be worked out.
        </p>
      ) : (
        <div role="region" aria-label="Expenses" tabIndex={0} className="relative overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-max border-collapse text-left text-sm">
            <caption className="sr-only">Expenses entered</caption>
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th scope="col" className="px-3 py-2.5 font-medium">
                  What
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">
                  Amount
                </th>
                <th scope="col" className="px-3 py-2.5 font-medium">
                  When
                </th>
                <th scope="col" className="px-3 py-2.5 font-medium">
                  Kind
                </th>
                {canEdit && (
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {expenses.map((row) => (
                <tr key={row.id} className="border-b border-line align-top last:border-b-0">
                  <td className="px-3 py-2">
                    <span className="font-medium">{row.category}</span>
                    {row.note && <span className="block max-w-72 truncate text-xs text-muted">{row.note}</span>}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatInrPrecise(row.amount)}
                    {row.recurrence === "monthly" && <span className="text-xs text-muted"> / month</span>}
                  </td>
                  <td className="px-3 py-2 text-ink-2">{when(row)}</td>
                  <td className="px-3 py-2 text-ink-2">{row.isFixed ? "Fixed overhead" : "Other"}</td>
                  {canEdit && (
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-0.5">
                        <Button variant="ghost" size="sm" onClick={() => setDraft(fromRow(row))}>
                          <Pencil size={14} aria-hidden />
                          Edit
                          <span className="sr-only"> {row.category}</span>
                        </Button>
                        <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, delete" onConfirm={() => remove(row.id)}>
                          <Trash2 size={14} aria-hidden />
                          Delete
                          <span className="sr-only"> {row.category}</span>
                        </ConfirmButton>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
