import type { ReactNode } from "react";
import { ColumnChooser } from "./ColumnChooser";

export type Column<Row> = {
  key: string;
  header: string;
  /** Numbers line up on the right. */
  align?: "left" | "right";
  render: (row: Row) => ReactNode;
  /** Hidden below the sm breakpoint, so a table of many columns still fits a phone. */
  hideOnNarrow?: boolean;
};

type Props<Row> = {
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** A last row, e.g. totals. */
  footer?: ReactNode;
  empty?: string;
};

/** A plain table. It scrolls sideways inside its own box rather than pushing the page wider. */
export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  footer,
  empty = "Nothing to show for this period.",
}: Props<Row>) {
  const tableId = caption
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  // Only a wide table is worth a chooser.
  const chooser = columns.length >= 6 && tableId !== "";
  return (
    <div data-dt={tableId} className="flex flex-col gap-1.5">
      {chooser && (
        <ColumnChooser
          tableId={tableId}
          columns={columns.map(({ key, header }) => ({ key, header }))}
        />
      )}
      <div
        role="region"
        aria-label={caption}
        tabIndex={0}
        className={`relative overflow-x-auto rounded-lg border border-line bg-surface ${rows.length > 12 ? "max-h-[34rem] overflow-y-auto" : ""}`}
      >
        <table className="w-full min-w-max border-collapse text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-xs text-ink-2">
              {columns.map((column) => (
                <th
                  key={column.key}
                  data-col={column.key}
                  scope="col"
                  className={`sticky top-0 z-10 bg-wash px-3 py-2.5 font-medium ${column.align === "right" ? "text-right" : ""} ${column.hideOnNarrow ? "hidden sm:table-cell" : ""}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-6 text-center text-muted"
                >
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="border-b border-line last:border-b-0 hover:bg-wash"
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      data-col={column.key}
                      className={`px-3 py-2.5 ${column.align === "right" ? "text-right tabular-nums" : ""} ${column.hideOnNarrow ? "hidden sm:table-cell" : ""}`}
                    >
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {footer && (
            <tfoot className="border-t border-line-strong bg-wash font-medium">
              {footer}
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
