import Link from "next/link";
import { Upload } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { CostChecklist } from "@/features/costs/CostChecklist";
import { CostRulesPanel } from "@/features/costs/CostRulesPanel";
import { ExpensesPanel } from "@/features/costs/ExpensesPanel";
import { ProductCostsTable } from "@/features/costs/ProductCostsTable";
import { can, permissionSet } from "@/lib/access/current-user";
import { canImportSource } from "@/lib/access/permissions";
import { canOpen } from "@/lib/access/routes";
import { loadCostSetup } from "@/lib/costs/queries";
import { EXPORTS } from "@/lib/export/catalog";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

const PATH = "/profitability/cost-master";

const EXPORT_IDS = ["product-costs", "cost-periods", "expenses"] as const;
const EXPORT_ITEMS = EXPORT_IDS.map((id) => ({ id, title: EXPORTS[id].title, description: EXPORTS[id].description }));

function Section({ id, title, children, lead }: { id: string; title: string; lead: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <p className="text-sm text-ink-2">{lead}</p>
      </div>
      {children}
    </section>
  );
}

export default async function CostMasterPage() {
  const user = await requireUser();
  const granted = permissionSet(user);
  if (!canOpen(granted, PATH)) return <AccessDenied />;

  const setup = await loadCostSetup(user.businessId);
  const canEdit = can(user, "manage.costs");
  const appModule = findModule(PATH);

  const actions = (
    <>
      {canImportSource(granted, "shopify") && (
        <Link href="/data/import-center?source=shopify&report=products" className={buttonClasses("secondary")}>
          <Upload size={16} aria-hidden />
          Import product costs
        </Link>
      )}
      <ExportMenu items={EXPORT_ITEMS} query="" />
    </>
  );

  return (
    <>
      <PageHeader title="Cost Master" description={appModule?.description} actions={actions} />
      <div className="flex flex-col gap-8">
        {!canEdit && (
          <Notice title="View only">Your role can see these costs but not change them. Someone with the Costs and expenses permission (Owner, Admin or Finance) can.</Notice>
        )}
        <CostChecklist setup={setup} />

        <Section id="product-costs" title="Product costs" lead="What each unit of a SKU costs you. Enter it without GST if you claim the GST back. Importing Shopify's products file (the Cost per item column) fills these in at once.">
          <ProductCostsTable rows={setup.skus} today={setup.today} canEdit={canEdit} />
        </Section>

        <Section
          id="other-costs"
          title="Other costs"
          lead="Packaging, handling and the rest. Where a courier or gateway report gives the real charge, the real charge is used and an estimate here is not."
        >
          <CostRulesPanel series={setup.series} channels={setup.channels} today={setup.today} canEdit={canEdit} />
        </Section>

        <Section id="expenses" title="Expenses" lead="Rent, salaries and other spending that doesn't grow with each order. The P&L takes these off contribution, spreading a monthly amount evenly over its days.">
          <ExpensesPanel expenses={setup.expenses} today={setup.today} canEdit={canEdit} />
        </Section>
      </div>
    </>
  );
}
