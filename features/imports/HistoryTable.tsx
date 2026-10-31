import { Download } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { formatInteger } from "@/lib/format";
import type { HistoryRow } from "@/lib/imports/state";
import { formatRange, formatWhen } from "./format";
import { ImportStatusBadge } from "./ImportStatusBadge";
import { RollbackButton } from "./RollbackButton";

/** Counts only mean something once an import has run to the end (and stay on record after a roll back). */
const hasCounts = (row: HistoryRow) => row.status === "complete" || row.status === "rolled_back";

function Count({ row, value }: { row: HistoryRow; value: number }) {
  return hasCounts(row) ? <>{formatInteger(value)}</> : <span className="text-muted">—</span>;
}

export function HistoryTable({ rows, timeZone }: { rows: HistoryRow[]; timeZone: string }) {
  return (
    <div role="region" aria-label="Import history" tabIndex={0} className="relative overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-max min-w-full border-collapse text-left text-sm">
        <caption className="sr-only">Every file imported, newest first</caption>
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th scope="col" className="px-4 py-2.5 font-medium">
              File
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Source and report
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Status
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Uploaded
            </th>
            <th scope="col" className="px-3 py-2.5 font-medium">
              Covers
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              Rows
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              New
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              Updated
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              Skipped
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              Errors
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-line last:border-b-0 align-top">
              <td className="px-4 py-3">
                <p className="max-w-64 truncate font-medium" title={row.fileName}>
                  {row.fileName}
                </p>
                <div className="-ml-2.5 mt-1 flex flex-wrap items-center gap-x-0.5">
                  <Link href={`/data/import-center?import=${row.id}`} className={buttonClasses("ghost", "sm")}>
                    {row.status === "complete" || row.status === "rolled_back" ? "Details" : "Continue"}
                    <span className="sr-only"> {row.fileName}</span>
                  </Link>
                  {row.status === "complete" && row.rejected > 0 && (
                    <a href={`/api/imports/${row.id}/errors`} download className={buttonClasses("ghost", "sm")}>
                      <Download size={14} aria-hidden />
                      Rejected rows
                      <span className="sr-only"> of {row.fileName}</span>
                    </a>
                  )}
                  {row.canRollback && <RollbackButton importId={row.id} fileName={row.fileName} />}
                </div>
              </td>
              <td className="px-3 py-3 whitespace-nowrap">
                <p>{row.sourceLabel}</p>
                <p className="text-xs text-muted">{row.reportLabel}</p>
              </td>
              <td className="px-3 py-3 whitespace-nowrap">
                <ImportStatusBadge status={row.status} />
              </td>
              <td className="px-3 py-3 whitespace-nowrap">
                <p>{formatWhen(row.uploadedAt, timeZone)}</p>
                <p className="text-xs text-muted">{row.uploadedBy}</p>
              </td>
              <td className="px-3 py-3 whitespace-nowrap">{formatRange(row.dateRange)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{row.rows > 0 ? formatInteger(row.rows) : <span className="text-muted">—</span>}</td>
              <td className="px-3 py-3 text-right tabular-nums">
                <Count row={row} value={row.created} />
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                <Count row={row} value={row.updated} />
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                <Count row={row} value={row.skipped} />
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                <Count row={row} value={row.errors} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
