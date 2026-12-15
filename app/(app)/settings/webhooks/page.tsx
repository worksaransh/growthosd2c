import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { WebhooksPanel } from "@/features/webhooks/WebhooksPanel";
import { can } from "@/lib/access/current-user";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";
import { KEEP_DAYS, WEBHOOK_SOURCES, listEndpoints, listEvents } from "@/lib/webhooks/service";

// Read again on every visit: calls arrive at any time.
export const dynamic = "force-dynamic";

export default async function WebhooksPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;
  const [endpoints, events] = await Promise.all([listEndpoints(user), listEvents(user, 20)]);
  const appModule = findModule("/settings/webhooks");
  // The public address of this app, if one is set (a tunnel or a host): without one, no outside service can reach it.
  const publicBase = (process.env.PUBLIC_BASE_URL ?? "").trim().replace(/\/+$/, "") || null;

  return (
    <>
      <PageHeader title="Webhooks" description={appModule?.description} />
      <WebhooksPanel endpoints={endpoints} events={events} publicBase={publicBase} keepDays={KEEP_DAYS} sources={WEBHOOK_SOURCES} />
    </>
  );
}
