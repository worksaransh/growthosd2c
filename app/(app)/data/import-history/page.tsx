import { ArrowLeft, ArrowRight, History, Upload } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { HistoryTable } from "@/features/imports/HistoryTable";
import { getBusiness } from "@/lib/business";
import { formatInteger } from "@/lib/format";
import { listImports } from "@/lib/imports/service";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

export default async function ImportHistoryPage(props: PageProps<"/data/import-history">) {
  const user = await requireUser();
  const query = await props.searchParams;
  const requested = Number.parseInt(typeof query.page === "string" ? query.page : "1", 10);
  const page = Number.isInteger(requested) && requested > 0 ? requested : 1;

  const [business, history] = await Promise.all([getBusiness(user.businessId), listImports(user.businessId, page)]);
  if (page > history.pages) redirect(`/data/import-history?page=${history.pages}`);
  const appModule = findModule("/data/import-history");

  return (
    <>
      <PageHeader title="Import History" description={appModule?.description} />

      {history.total === 0 ? (
        <EmptyState
          icon={History}
          title="No imports yet"
          description="Every file you upload is recorded here, with what it contained and what became of it."
          action={
            <Link href="/data/import-center" className={buttonClasses("primary")}>
              <Upload size={16} aria-hidden />
              Open the Import Center
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <HistoryTable rows={history.rows} timeZone={business.timezone} />

          <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-ink-2">
              {formatInteger(history.total)} import{history.total === 1 ? "" : "s"} · page {formatInteger(page)} of {formatInteger(history.pages)}
            </p>
            <div className="flex items-center gap-2">
              {page > 1 ? (
                <Link href={`/data/import-history?page=${page - 1}`} className={buttonClasses("secondary")}>
                  <ArrowLeft size={16} aria-hidden />
                  Newer
                </Link>
              ) : null}
              {page < history.pages ? (
                <Link href={`/data/import-history?page=${page + 1}`} className={buttonClasses("secondary")}>
                  Older
                  <ArrowRight size={16} aria-hidden />
                </Link>
              ) : null}
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
