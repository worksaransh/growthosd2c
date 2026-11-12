"use client";

import { Search } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { setProductCostsAction } from "@/app/(app)/profitability/cost-master/actions";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { FIELD } from "@/features/access/ui";
import { resolveFrom, type FromChoice } from "@/lib/costs/applies-from";
import type { SkuCostRow } from "@/lib/costs/queries";
import { COST_BASELINE } from "@/lib/costs/types";
import { parseAmount } from "@/lib/costs/validate";
import { formatDate } from "@/lib/date-range";
import { formatInrPrecise, formatInteger } from "@/lib/format";

type Edit = { value: string; from: FromChoice };
type Filter = "all" | "missing";

const PAGE = 50;

const keyOf = (sku: string) => sku.trim().toLowerCase();
const hasHistory = (row: SkuCostRow) => row.history.length > 0;
/** The cost a row shows today, as the text in its box. */
const shown = (row: SkuCostRow) => (row.cost ? String(row.cost.value) : "");

const sinceText = (row: SkuCostRow): string | null => {
  if (!row.cost) return row.ended ? `Ended ${formatDate(row.ended.until)} (was ${formatInrPrecise(row.ended.value)})` : null;
  return row.cost.since === COST_BASELINE ? "From the start" : `Since ${formatDate(row.cost.since)}`;
};

type Props = { rows: SkuCostRow[]; today: string; canEdit: boolean };

/** Every SKU that has sold, with its cost per unit: type it in, or import Shopify's products file. A change can start today or on a date, so earlier days keep their cost. */
export function ProductCostsTable({ rows, today, canEdit }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(() => (rows.some((row) => row.cost === null && row.revenue > 0) ? "missing" : "all"));
  const [limit, setLimit] = useState(PAGE);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "missing" && row.cost !== null) return false;
      return needle === "" || row.sku.toLowerCase().includes(needle) || (row.title ?? "").toLowerCase().includes(needle);
    });
  }, [rows, query, filter]);

  const missingCount = rows.filter((row) => row.cost === null && row.revenue > 0).length;
  const dirty = rows.filter((row) => {
    const edit = edits[keyOf(row.sku)];
    return edit !== undefined && edit.value.trim() !== shown(row);
  });

  function change(row: SkuCostRow, value: string) {
    setMessage(null);
    setEdits((current) => {
      const existing = current[keyOf(row.sku)];
      const from: FromChoice = existing?.from ?? { mode: hasHistory(row) ? "today" : "start", date: today };
      return { ...current, [keyOf(row.sku)]: { value, from } };
    });
  }

  function changeFrom(row: SkuCostRow, from: FromChoice) {
    setEdits((current) => ({ ...current, [keyOf(row.sku)]: { value: current[keyOf(row.sku)]?.value ?? shown(row), from } }));
  }

  function save(which: SkuCostRow[]) {
    setMessage(null);
    const payload = which.map((row) => {
      const edit = edits[keyOf(row.sku)];
      return { sku: row.sku, value: edit.value.trim(), effectiveFrom: resolveFrom(edit.from, today) };
    });
    const unreadable = which.find((row) => parseAmount(edits[keyOf(row.sku)].value) === null);
    if (unreadable) {
      setMessage({ tone: "error", text: `${unreadable.sku}: enter the cost as a number, such as 62 or 62.50.` });
      return;
    }
    startTransition(async () => {
      const result = await setProductCostsAction(payload);
      if (!result.ok) {
        setMessage({ tone: "error", text: result.error });
        return;
      }
      setEdits((current) => {
        const next = { ...current };
        for (const row of which) delete next[keyOf(row.sku)];
        return next;
      });
      const { changed, unchanged } = result.data;
      setMessage({ tone: "success", text: `${changed === 1 ? "Saved 1 cost" : `Saved ${changed} costs`}${unchanged > 0 ? ` (${unchanged} already had that cost)` : ""}.` });
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-52 flex-1 sm:max-w-xs">
          <span className="sr-only">Search SKUs</span>
          <Search size={15} aria-hidden className="pointer-events-none absolute left-2.5 top-2.5 text-muted" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search SKU or name" className={`${FIELD} pl-8`} />
        </label>
        <div role="group" aria-label="Which SKUs to show" className="inline-flex overflow-hidden rounded-md border border-line-strong text-sm">
          {(
            [
              ["missing", `Without a cost (${missingCount})`],
              ["all", `All (${rows.length})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setLimit(PAGE);
              }}
              className={`h-9 px-3 transition-colors ${filter === value ? "bg-ink text-page" : "bg-surface hover:bg-wash"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {canEdit && dirty.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" onClick={() => setEdits({})} disabled={pending}>
              Discard
            </Button>
            <Button variant="primary" onClick={() => save(dirty)} disabled={pending}>
              {pending ? "Saving…" : `Save ${dirty.length} change${dirty.length === 1 ? "" : "s"}`}
            </Button>
          </div>
        )}
      </div>

      {message && (
        <Notice tone={message.tone} live>
          {message.text}
        </Notice>
      )}

      <div role="region" aria-label="Product costs" tabIndex={0} className="relative overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-max border-collapse text-left text-sm">
          <caption className="sr-only">Cost per unit for each SKU that has sold</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="px-3 py-2.5 font-medium">
                SKU
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Units sold
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">
                Sales
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Cost per unit
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium">
                Notes
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted">
                  {rows.length === 0 ? "No SKUs yet. They appear once orders are imported." : filter === "missing" && query === "" ? "Every SKU that has sold has a cost." : "No SKU matches that."}
                </td>
              </tr>
            ) : (
              visible.slice(0, limit).map((row) => {
                const edit = edits[keyOf(row.sku)];
                const isDirty = edit !== undefined && edit.value.trim() !== shown(row);
                return (
                  <tr key={row.sku} className="border-b border-line align-top last:border-b-0">
                    <td className="px-3 py-2">
                      <span className="font-medium">{row.sku}</span>
                      {row.title && <span className="block max-w-72 truncate text-xs text-muted">{row.title}</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.units > 0 ? formatInteger(row.units) : <span className="text-muted">—</span>}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.revenue > 0 ? formatInrPrecise(row.revenue) : <span className="text-muted">—</span>}</td>
                    <td className="px-3 py-2">
                      {canEdit ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span aria-hidden className="text-ink-2">
                              ₹
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Cost per unit of ${row.sku}`}
                              value={edit?.value ?? shown(row)}
                              placeholder="Not set"
                              disabled={pending}
                              onChange={(event) => change(row, event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" && isDirty) save([row]);
                              }}
                              className={`${FIELD} w-28 text-right tabular-nums`}
                            />
                            {isDirty && (
                              <Button size="sm" variant="secondary" onClick={() => save([row])} disabled={pending}>
                                Save
                                <span className="sr-only"> {row.sku}</span>
                              </Button>
                            )}
                          </div>
                          {isDirty && hasHistory(row) && (
                            <label className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
                              Applies
                              <select
                                aria-label={`When the new cost of ${row.sku} starts`}
                                value={edit.from.mode}
                                onChange={(event) => changeFrom(row, { ...edit.from, mode: event.target.value as FromChoice["mode"] })}
                                className={`${FIELD} h-8 w-auto text-xs`}
                              >
                                <option value="today">from today</option>
                                <option value="start">from the start (fixing a mistake)</option>
                                <option value="date">from a date</option>
                              </select>
                              {edit.from.mode === "date" && (
                                <input
                                  type="date"
                                  aria-label={`Start date of the new cost of ${row.sku}`}
                                  value={edit.from.date}
                                  onChange={(event) => changeFrom(row, { ...edit.from, date: event.target.value })}
                                  className={`${FIELD} h-8 w-auto text-xs`}
                                />
                              )}
                            </label>
                          )}
                        </div>
                      ) : row.cost ? (
                        <span className="tabular-nums">{formatInrPrecise(row.cost.value)}</span>
                      ) : (
                        <span className="text-muted">Not set</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-ink-2">
                      {sinceText(row)}
                      {row.cost?.imported && <span className="block">From a products file</span>}
                      {row.upcoming && (
                        <span className="block">
                          {formatInrPrecise(row.upcoming.value)} from {formatDate(row.upcoming.from)}
                        </span>
                      )}
                      {row.history.length > 1 && <span className="block text-muted">{row.history.length} periods</span>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {visible.length > limit && (
        <div>
          <Button variant="secondary" onClick={() => setLimit((current) => current + PAGE)}>
            Show {Math.min(PAGE, visible.length - limit)} more
          </Button>
          <span className="ml-3 text-xs text-muted">
            Showing {limit} of {visible.length}
          </span>
        </div>
      )}
    </div>
  );
}
