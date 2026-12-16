import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { ConnectionsPanel } from "@/features/connections/ConnectionsPanel";
import { can } from "@/lib/access/current-user";
import { getBusiness } from "@/lib/business";
import { listConnections } from "@/lib/connections/service";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

// Read again on every visit: how a connection is doing changes with the clock, and the keys never come back out of the database.
export const dynamic = "force-dynamic";

export default async function ConnectionsPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;
  const [business, connections] = await Promise.all([getBusiness(user.businessId), listConnections(user.businessId)]);
  const appModule = findModule("/settings/connections");

  return (
    <>
      <PageHeader title="Connections" description={appModule?.description} />
      <ConnectionsPanel connections={connections} timezone={business.timezone} brandName={business.name} />
    </>
  );
}
