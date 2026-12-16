"use client";

import { ArrowRight, Check, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { switchBrandAction } from "@/app/(app)/actions";
import { createBrandAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { FIELD } from "@/features/access/ui";
import type { BrandRow } from "@/lib/access/brands";
import { MONTH_NAMES } from "@/lib/settings/business-rules";
import { BrandChip } from "./BrandChip";

type Props = { brands: BrandRow[]; activeId: string; canAdd: boolean; timezones: string[] };

/** The brands the person can open, with their role in each, and (for Owners) a form to add another. */
export function BrandsPanel({ brands, activeId, canAdd, timezones }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);

  function open(id: string) {
    startTransition(async () => {
      const result = await switchBrandAction(id);
      if (!result.ok) return;
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Notice title="One sign-in, one brand at a time">
        Each brand keeps its own orders, ad figures, shipments, payments, costs, stock, alerts, imports, team and roles. Nothing is added across brands, and nothing from one brand
        shows in another. Your password and authenticator are the same for all of them.
      </Notice>

      <ul className="grid gap-3 md:grid-cols-2" aria-label="Your brands">
        {brands.map((brand) => (
          <li key={brand.id} className="flex items-start gap-3 rounded-lg border border-line bg-surface p-4">
            <BrandChip id={brand.id} name={brand.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{brand.name}</p>
              <p className="mt-0.5 text-sm text-ink-2">
                Your role{brand.roles.length === 1 ? "" : "s"}: {brand.roles.length > 0 ? brand.roles.join(", ") : "none"}
              </p>
              <p className="text-xs text-muted">
                {brand.members} {brand.members === 1 ? "person" : "people"} · {brand.timezone}
              </p>
            </div>
            {brand.id === activeId ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">
                <Check size={12} aria-hidden className="text-good" />
                Open now
              </span>
            ) : (
              <Button size="sm" onClick={() => open(brand.id)} disabled={pending}>
                Open
                <ArrowRight size={14} aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>

      {canAdd ? (
        adding ? (
          <AddBrandForm
            timezones={timezones}
            onCancel={() => setAdding(false)}
            onAdded={() => {
              router.push("/");
              router.refresh();
            }}
          />
        ) : (
          <div>
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden />
              Add a brand
            </Button>
          </div>
        )
      ) : (
        <p className="text-sm text-ink-2">Only an Owner can add a brand.</p>
      )}
    </div>
  );
}

function AddBrandForm({ timezones, onAdded, onCancel }: { timezones: string[]; onAdded: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [month, setMonth] = useState("4");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createBrandAction({ name, timezone, financialYearStart: month });
      if (result.ok) onAdded();
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} aria-labelledby="add-brand-title" className="flex max-w-2xl flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div>
        <h2 id="add-brand-title" className="text-base font-semibold">
          Add a brand
        </h2>
        <p className="mt-1 text-sm text-ink-2">It starts empty, with you as its Owner. You land in it next, and can add its team, import its files and set its costs there.</p>
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Brand name
        <input type="text" required value={name} onChange={(event) => setName(event.target.value)} className={FIELD} maxLength={80} autoComplete="off" placeholder="Brand A" />
        <span className="text-xs font-normal text-ink-2">Shown in the switcher and at the top of every export for this brand.</span>
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Time zone
          <select value={timezone} onChange={(event) => setTimezone(event.target.value)} className={FIELD}>
            {timezones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Financial year starts in
          <select value={month} onChange={(event) => setMonth(event.target.value)} className={FIELD}>
            {MONTH_NAMES.map((label, index) => (
              <option key={label} value={String(index + 1)}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={pending || name.trim() === ""}>
          {pending ? "Adding…" : "Add brand"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
