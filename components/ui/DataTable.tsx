import type { ReactNode } from "react";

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
export function DataTable<Row>({ caption, columns, rows, rowKey, footer, empty = "Nothing to show for this period." }: Props<Row>) {
  return (
    <div role="region" aria-label={caption} tabIndex={0} className={`relative overflow-x-auto rounded-lg border border-line bg-surface ${rows.length > 12 ? "max-h-[34rem] overflow-y-auto" : ""}`}>
      <table className="w-full min-w-max border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-xs text-ink-2">
            {columns.map((column) => (
              <th key={column.key} scope="col" className={`sticky top-0 z-10 bg-wash px-3 py-2.5 font-medium ${column.align === "right" ? "text-right" : ""} ${column.hideOnNarrow ? "hidden sm:table-cell" : ""}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-muted">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)} className="border-b border-line last:border-b-0 hover:bg-wash">
                {columns.map((column) => (
                  <td key={column.key} className={`px-3 py-2.5 ${column.align === "right" ? "text-right tabular-nums" : ""} ${column.hideOnNarrow ? "hidden sm:table-cell" : ""}`}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {footer && <tfoot className="border-t border-line-strong bg-wash font-medium">{footer}</tfoot>}
      </table>
    </div>
  );
}
