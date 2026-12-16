import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { permissionSet } from "@/lib/access/current-user";
import { ANY_IMPORT, hasAccess, importableSources } from "@/lib/access/permissions";
import { ImportWizard } from "@/features/imports/ImportWizard";
import { selectionQuery, type Selection } from "@/features/imports/selection";
import { getBusiness } from "@/lib/business";
import { isImportSource, isReportTypeOf } from "@/lib/imports/catalog";
import { ImportError } from "@/lib/imports/errors";
import { listDefinitions } from "@/lib/imports/registry";
import { getImportState, listUnfinished, sourceCards } from "@/lib/imports/service";
import type { ImportState } from "@/lib/imports/state";
import { MAX_UPLOAD_BYTES, MAX_XLSX_BYTES } from "@/lib/imports/storage";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

const first = (value: string | string[] | undefined) => (typeof value === "string" ? value : null);

/** A source and report named in the URL: the setup checklist links to one, and "replace file" returns to one. */
function selectionFromQuery(query: Record<string, string | string[] | undefined>): Selection {
  const source = first(query.source);
  const report = first(query.report);
  if (!source || !isImportSource(source)) return { source: null, sourceName: "", reportType: null, reportName: "" };
  return {
    source,
    sourceName: source === "custom" ? (first(query.name) ?? "").slice(0, 60) : "",
    reportType: source !== "custom" && report && isReportTypeOf(source, report) ? report : null,
    reportName: source === "custom" ? (first(query.reportName) ?? "").slice(0, 40) : "",
  };
}

export default async function ImportCenterPage(props: PageProps<"/data/import-center">) {
  const user = await requireUser();
  const granted = permissionSet(user);
  if (!hasAccess(granted, ANY_IMPORT)) return <AccessDenied />;
  // Imports are granted per source: the page only offers, lists and opens what this person may import.
  const allowed = importableSources(granted);

  const query = await props.searchParams;
  const importId = first(query.import);
  const named = selectionFromQuery(query);
  const initialSelection: Selection =
    named.source !== null && !allowed.includes(named.source) ? { source: null, sourceName: "", reportType: null, reportName: "" } : named;
  const appModule = findModule("/data/import-center");

  let initialState: ImportState | null = null;
  let notice: string | null = null;
  if (importId) {
    try {
      const found = await getImportState(user.businessId, importId);
      if (allowed.includes(found.source)) initialState = found;
      else notice = "Your role can't open that import.";
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      notice = "That import couldn't be found. It may have been discarded.";
    }
  }

  const [business, allCards, unfinished] = await Promise.all([
    getBusiness(user.businessId),
    sourceCards(user.businessId),
    listUnfinished(user.businessId, allowed),
  ]);
  const cards = allCards.filter((card) => allowed.includes(card.key));

  return (
    <>
      <PageHeader title="Import Center" description={appModule?.description} />
      <ImportWizard
        // What the URL names decides which import is open, so a different URL starts the wizard afresh.
        key={`${initialState?.id ?? ""}?${selectionQuery(initialSelection)}`}
        cards={cards}
        definitions={listDefinitions().map((def) => ({ source: def.source, reportType: def.reportType, label: def.label, loads: !!def.normalize }))}
        unfinished={unfinished}
        initialState={initialState}
        initialSelection={initialSelection}
        notice={notice}
        limits={{ csvBytes: MAX_UPLOAD_BYTES, xlsxBytes: MAX_XLSX_BYTES }}
        timeZone={business.timezone}
      />
    </>
  );
}
