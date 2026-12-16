"use client";

import { Download } from "lucide-react";
import { Popover } from "./Popover";
import { buttonClasses } from "./Button";

export type ExportItem = { id: string; title: string; description: string };

const LINK = "inline-flex h-7 items-center rounded-md border border-line-strong px-2.5 text-xs font-medium hover:bg-wash";

/**
 * Downloads what the screen shows. Each export is offered as CSV and as an Excel workbook (with live formulas); both
 * carry the screen's date filters, and the server checks again that the signed-in person may have it.
 */
export function ExportMenu({ items, query }: { items: ExportItem[]; query: string }) {
  if (items.length === 0) return null;
  const href = (id: string, format: "csv" | "xlsx") => `/api/export/${id}?format=${format}${query ? `&${query}` : ""}`;

  return (
    <Popover
      align="right"
      panelClassName="w-80 p-2"
      buttonClassName={buttonClasses("secondary")}
      label={
        <>
          <Download size={16} aria-hidden />
          Export
        </>
      }
    >
      {() => (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-1.5 px-1 py-2.5 first:pt-1 last:pb-1">
              <div>
                <p className="text-sm font-medium">{item.title}</p>
                <p className="text-xs text-muted">{item.description}</p>
              </div>
              <div className="flex gap-2">
                <a href={href(item.id, "csv")} download className={LINK}>
                  CSV
                  <span className="sr-only"> of {item.title}</span>
                </a>
                <a href={href(item.id, "xlsx")} download className={LINK}>
                  Excel
                  <span className="sr-only"> workbook of {item.title}</span>
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}
