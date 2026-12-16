import { getSource, reportTypeLabel, slugifyReportType } from "@/lib/imports/catalog";
import type { ImportSource } from "@/lib/imports/types";

/** What the user has picked on the first step. For "Other" sources the names are typed, not chosen. */
export type Selection = {
  source: ImportSource | null;
  sourceName: string;
  reportType: string | null;
  reportName: string;
};

/** A complete choice, ready to upload against. */
export type Target = {
  source: ImportSource;
  /** Only for "Other" sources: the name the user gave. */
  sourceName?: string;
  reportType: string;
  sourceLabel: string;
  reportLabel: string;
};

export const EMPTY_SELECTION: Selection = { source: null, sourceName: "", reportType: null, reportName: "" };

export function resolveTarget(selection: Selection): Target | null {
  const { source } = selection;
  if (!source) return null;

  if (source === "custom") {
    const sourceName = selection.sourceName.trim();
    const reportType = slugifyReportType(selection.reportName);
    if (!sourceName || !reportType) return null;
    return { source, sourceName, reportType, sourceLabel: sourceName, reportLabel: selection.reportName.trim() };
  }

  if (!selection.reportType) return null;
  return {
    source,
    reportType: selection.reportType,
    sourceLabel: getSource(source)?.label ?? source,
    reportLabel: reportTypeLabel(source, selection.reportType),
  };
}

/** The query string that reopens the first screen with this choice filled in (empty when nothing is chosen). */
export function selectionQuery(selection: Selection): string {
  const query = new URLSearchParams();
  if (selection.source) query.set("source", selection.source);
  if (selection.reportType) query.set("report", selection.reportType);
  if (selection.sourceName) query.set("name", selection.sourceName);
  if (selection.reportName) query.set("reportName", selection.reportName);
  return query.toString();
}
