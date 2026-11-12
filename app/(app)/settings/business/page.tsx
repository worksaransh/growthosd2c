import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { BusinessForm } from "@/features/settings/BusinessForm";
import { can } from "@/lib/access/current-user";
import { findModule } from "@/lib/nav";
import { knownTimeZones } from "@/lib/settings/business-rules";
import { readBusinessSettings } from "@/lib/settings/business";
import { requireUser } from "@/lib/session";

export default async function BusinessSettingsPage() {
  const user = await requireUser();
  if (!can(user, "admin.users")) return <AccessDenied />;
  const settings = await readBusinessSettings(user.businessId);
  const appModule = findModule("/settings/business");
  // The business's own zone first, then India's, then the rest in order.
  const zones = knownTimeZones();
  const timezones = [...new Set([settings.timezone, "Asia/Kolkata", ...zones])];

  return (
    <>
      <PageHeader title="Business" description={appModule?.description} />
      <BusinessForm initial={settings} timezones={timezones} />
    </>
  );
}
