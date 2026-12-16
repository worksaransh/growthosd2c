"use client";

import { ArrowRight, CircleCheck, CreditCard, FileSpreadsheet, Megaphone, Search, ShoppingBag, Truck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { SourceLogo } from "@/components/brand/SourceLogo";
import { Notice } from "@/components/ui/Notice";
import { formatInteger } from "@/lib/format";
import { getSource } from "@/lib/imports/catalog";
import { isDiscardable, type DefinitionSummary, type HistoryRow, type SourceCard } from "@/lib/imports/state";
import type { ImportSource } from "@/lib/imports/types";
import { formatRange, formatWhen } from "./format";
import { ImportStatusBadge } from "./ImportStatusBadge";
import { resolveTarget, type Selection } from "./selection";

const ICONS: Record<ImportSource, LucideIcon> = {
  shopify: ShoppingBag,
  meta_ads: Megaphone,
  google_ads: Search,
  prozo: Truck,
  shiprocket: Truck,
  delhivery: Truck,
  payu: CreditCard,
  custom: FileSpreadsheet,
};

const inputClass =
  "h-9 w-full rounded-md border border-line-strong bg-surface px-3 text-sm placeholder:text-muted";

type SourceStepProps = {
  cards: SourceCard[];
  definitions: DefinitionSummary[];
  unfinished: HistoryRow[];
  selection: Selection;
  timeZone: string;
  onSelect: (next: Selection) => void;
  onContinue: () => void;
  onDiscardUnfinished: (importId: string) => Promise<void>;
};

function cardStatus(card: SourceCard): string {
  if (card.loaded) {
    return `${formatInteger(card.records)} records loaded · ${formatRange(card.dateRange)}`;
  }
  if (card.imports > 0) return `${formatInteger(card.imports)} file${card.imports === 1 ? "" : "s"} stored, none used by a dashboard yet`;
  return "Nothing uploaded yet";
}

export function SourceStep({ cards, definitions, unfinished, selection, timeZone, onSelect, onContinue, onDiscardUnfinished }: SourceStepProps) {
  const source = selection.source ? getSource(selection.source) : undefined;
  const target = resolveTarget(selection);
  const definition = target && definitions.find((def) => def.source === target.source && def.reportType === target.reportType);

  return (
    <section aria-labelledby="step-title">
      <h2 id="step-title" data-step-heading tabIndex={-1} className="text-base font-semibold focus:outline-none">
        Where does the file come from?
      </h2>
      <p className="mt-1 text-sm text-ink-2">
        Pick the system you exported it from. Files are checked first and only loaded after you confirm, and every import can be rolled back.
      </p>

      <fieldset className="mt-4">
        <legend className="sr-only">Data source</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => {
            const Icon = ICONS[card.key];
            const selected = selection.source === card.key;
            return (
              <label
                key={card.key}
                className="relative flex cursor-pointer gap-3 rounded-lg border border-line bg-surface p-4 transition-colors hover:bg-wash has-checked:border-ink has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
              >
                <input
                  type="radio"
                  name="source"
                  value={card.key}
                  checked={selected}
                  onChange={() => onSelect({ ...selection, source: card.key, reportType: null })}
                  className="sr-only"
                />
                {card.key === "custom" ? (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-line text-ink-2">
                    <Icon size={18} aria-hidden />
                  </span>
                ) : (
                  <SourceLogo source={card.key} size={36} />
                )}
                <span className="min-w-0 pr-5">
                  <span className="block text-sm font-semibold">{card.label}</span>
                  <span className="block text-xs text-ink-2">{card.blurb}</span>
                  <span className="mt-2 block text-xs text-muted">{cardStatus(card)}</span>
                </span>
                {selected && <CircleCheck size={18} aria-hidden className="absolute right-3 top-3 text-ink" />}
              </label>
            );
          })}
        </div>
      </fieldset>

      {selection.source === "custom" && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Source name</span>
            <input
              value={selection.sourceName}
              onChange={(event) => onSelect({ ...selection, sourceName: event.target.value })}
              maxLength={60}
              placeholder="For example, BlueDart"
              className={inputClass}
            />
            <span className="text-xs text-muted">The company or tool the file came from.</span>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Report name</span>
            <input
              value={selection.reportName}
              onChange={(event) => onSelect({ ...selection, reportName: event.target.value })}
              maxLength={40}
              placeholder="For example, Courier invoice"
              className={inputClass}
            />
            <span className="text-xs text-muted">What the file contains.</span>
          </label>
        </div>
      )}

      {source && source.key !== "custom" && (
        <fieldset className="mt-6">
          <legend className="text-sm font-medium">Which report is it?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {source.reportTypes.map((type) => {
              const selected = selection.reportType === type.key;
              return (
                <label
                  key={type.key}
                  className="relative flex cursor-pointer items-center rounded-md border border-line bg-surface px-3 py-2.5 text-sm transition-colors hover:bg-wash has-checked:border-ink has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
                >
                  <input
                    type="radio"
                    name="reportType"
                    value={type.key}
                    checked={selected}
                    onChange={() => onSelect({ ...selection, reportType: type.key })}
                    className="sr-only"
                  />
                  <span className="pr-6">{type.label}</span>
                  {selected && <CircleCheck size={16} aria-hidden className="absolute right-3 text-ink" />}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {target && (
        <div className="mt-4">
          {definition?.loads ? (
            <Notice tone="success" title={`${target.sourceLabel} ${target.reportLabel} is mapped automatically`}>
              Its columns are recognised, and valid rows are loaded into your dashboards.
            </Notice>
          ) : (
            <Notice tone="info" title="No importer for this report yet">
              The file is still checked and kept exactly as uploaded, with every row traceable to this import. It won&apos;t feed a
              dashboard until an importer for this report exists.
            </Notice>
          )}
        </div>
      )}

      <div className="mt-6 flex justify-end">
        <Button variant="primary" disabled={!target} onClick={onContinue}>
          Continue
          <ArrowRight size={16} aria-hidden />
        </Button>
      </div>

      {unfinished.length > 0 && (
        <section className="mt-10" aria-labelledby="unfinished-title">
          <h3 id="unfinished-title" className="mb-2 text-sm font-semibold">
            Unfinished imports
          </h3>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {unfinished.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-sm font-medium">{row.fileName}</p>
                  <p className="truncate text-xs text-muted">
                    {row.sourceLabel} · {row.reportLabel} · {formatWhen(row.uploadedAt, timeZone)}
                  </p>
                </div>
                <ImportStatusBadge status={row.status} />
                <div className="flex items-center gap-2">
                  <Link href={`/data/import-center?import=${row.id}`} className={buttonClasses("secondary")}>
                    Resume
                    <span className="sr-only"> {row.fileName}</span>
                  </Link>
                  {isDiscardable(row.status) && (
                    <ConfirmButton variant="ghost" confirmLabel="Yes, discard" onConfirm={() => onDiscardUnfinished(row.id)}>
                      Discard
                    </ConfirmButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
