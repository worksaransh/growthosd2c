import { CircleCheck, CircleMinus, Download, Lock, TriangleAlert } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { EXPORTS, type ExportId } from "@/lib/export/catalog";
import type { CoverageNote, CoverageState } from "@/lib/reports/build";
import type { ReportDef } from "@/lib/reports/catalog";

const STATE: Record<CoverageState, { icon: typeof CircleCheck; className: string; label: string }> = {
  complete: { icon: CircleCheck, className: "text-good", label: "Whole period" },
  partial: { icon: TriangleAlert, className: "text-warning", label: "Partial" },
  none: { icon: CircleMinus, className: "text-muted", label: "Nothing for these dates" },
  never: { icon: CircleMinus, className: "text-muted", label: "Not imported" },
};

type Props = {
  report: ReportDef;
  included: ExportId[];
  leftOut: ExportId[];
  coverage: CoverageNote[];
  /** The date filters, as a query string. */
  query: string;
};

/** One ready-made report: what it holds, what is left out for this person's role, how far the data reaches, and the download. */
export function ReportCard({ report, included, leftOut, coverage, query }: Props) {
  const nothingToShow = coverage.length > 0 && coverage.every((note) => note.state === "never");
  const href = `/api/reports/${report.id}?format=xlsx${query ? `&${query}` : ""}`;
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <div>
        <h3 className="text-base font-semibold">{report.title}</h3>
        <p className="mt-0.5 text-sm text-ink-2">{report.description}</p>
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted">Sheets</p>
        <ul className="mt-1 flex flex-col gap-1 text-sm">
          {included.map((id) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span>{EXPORTS[id].title}</span>
              <a href={`/api/export/${id}?format=csv${query ? `&${query}` : ""}`} download className="text-xs text-ink-2 underline underline-offset-2 hover:text-ink">
                CSV
                <span className="sr-only"> of {EXPORTS[id].title}</span>
              </a>
            </li>
          ))}
          {leftOut.map((id) => (
            <li key={id} className="flex items-center gap-1.5 text-ink-2">
              <Lock size={12} aria-hidden className="shrink-0 text-muted" />
              <span>
                {EXPORTS[id].title} <span className="text-xs">(left out: your role can&apos;t see it)</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted">What the files cover for these dates</p>
        <ul className="mt-1 flex flex-col gap-1.5 text-sm">
          {coverage.map((note) => {
            const { icon: Icon, className, label } = STATE[note.state];
            return (
              <li key={note.kind} className="flex items-start gap-2">
                <Icon size={14} aria-hidden className={`mt-0.5 shrink-0 ${className}`} />
                <span>
                  <span className="font-medium">{note.label}</span> <span className="text-xs uppercase tracking-wide text-ink-2">{note.badge ?? label}</span>
                  <span className="block text-xs text-ink-2">{note.text}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-3">
        {nothingToShow ? (
          <p className="text-sm text-ink-2">Import the files above first: a report is made from what has been imported.</p>
        ) : (
          <a href={href} download className={buttonClasses("primary")}>
            <Download size={16} aria-hidden />
            Download Excel workbook
            <span className="sr-only"> for {report.title}</span>
          </a>
        )}
      </div>
    </li>
  );
}
