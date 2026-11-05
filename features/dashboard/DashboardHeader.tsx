import { ScopeSummary } from "@/components/shell/ScopeSummary";
import { PageHeader } from "@/components/ui/PageHeader";
import type { DashboardContext } from "@/lib/dashboard/context";
import { COMPARE_LABELS } from "@/lib/date-range";
import type { ExportId } from "@/lib/export/catalog";
import { findModule, type SourceKey } from "@/lib/nav";
import { PageActions } from "./PageActions";

type Props = {
  ctx: DashboardContext;
  path: string;
  importSources: SourceKey[];
  exportIds: ExportId[];
  hasData: boolean;
};

/** The title, the Import and Export buttons, and the line that states exactly which dates the screen covers. */
export function DashboardHeader({ ctx, path, importSources, exportIds, hasData }: Props) {
  const appModule = findModule(path)!;
  return (
    <>
      <PageHeader
        title={appModule.title}
        description={appModule.description}
        actions={<PageActions granted={ctx.granted} importSources={importSources} exportIds={exportIds} query={ctx.query} hasData={hasData} />}
      />
      <ScopeSummary range={ctx.scope.range} compare={ctx.scope.compare} compareLabel={COMPARE_LABELS[ctx.filters.compare.preset]} />
    </>
  );
}
