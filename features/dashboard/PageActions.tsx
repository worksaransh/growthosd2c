import { SyncButton } from "@/components/shell/SyncButton";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { ImportMenu } from "@/components/ui/ImportMenu";
import {
  hasAccess,
  importableSources,
  type PermissionKey,
} from "@/lib/access/permissions";
import { EXPORTS, type ExportId } from "@/lib/export/catalog";
import { SOURCE_LABELS, type SourceKey } from "@/lib/nav";

type Props = {
  granted: ReadonlySet<PermissionKey>;
  /** The sources whose files feed this screen. The Import button only offers the ones this person may import. */
  importSources: SourceKey[];
  exportIds: ExportId[];
  /** The date filters, as a query string. */
  query: string;
  /** Hide Export while there is nothing to export. */
  hasData?: boolean;
};

/** The Import and Export buttons in a screen's header, trimmed to what the signed-in person may do. */
export function PageActions({
  granted,
  importSources,
  exportIds,
  query,
  hasData = true,
}: Props) {
  const mayImport = new Set(importableSources(granted));
  const choices = importSources
    .filter((source) => mayImport.has(source))
    .map((source) => ({ source, label: SOURCE_LABELS[source] }));
  const items = hasData
    ? exportIds
        .filter((id) => hasAccess(granted, EXPORTS[id].access))
        .map((id) => ({
          id,
          title: EXPORTS[id].title,
          description: EXPORTS[id].description,
        }))
    : [];
  return (
    <>
      {importSources.length > 0 && (
        <SyncButton variant="page" canSync={granted.has("admin.users")} />
      )}
      <ImportMenu choices={choices} />
      <ExportMenu items={items} query={query} />
    </>
  );
}
