import {
  FilterNavigationProvider,
  MainRegion,
} from "@/components/shell/FilterNavigation";
import { FreshnessBar } from "@/components/shell/FreshnessBar";
import { Header } from "@/components/shell/Header";
import { ModuleTabs } from "@/components/shell/ModuleTabs";
import { SidebarContent } from "@/components/shell/Sidebar";
import { SyncButton } from "@/components/shell/SyncButton";
import { TwoStepNudge } from "@/features/access/TwoStepNudge";
import { SampleBanner } from "@/features/dashboard/SampleBanner";
import { permissionSet } from "@/lib/access/current-user";
import { isOwner } from "@/lib/access/permissions";
import { openAlerts } from "@/lib/alerts/service";
import { getBusiness } from "@/lib/business";
import { requireUser } from "@/lib/session";
import { signOutAction } from "./actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const business = await getBusiness(user.businessId);
  // What is waiting on the Alerts screen, as the last check left it: the count shown beside it.
  const granted = permissionSet(user);
  const alerts = granted.has("view.alerts")
    ? await openAlerts(user.businessId, granted)
    : null;
  const counts = { "/alerts": alerts?.length ?? 0 };
  const day = (d: Date) =>
    d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "Asia/Kolkata",
    });
  const notices = alerts
    ? alerts
        .slice(0, 5)
        .map((a) => ({
          id: a.id,
          severity: a.severity,
          message: a.message,
          about: a.about,
          whenText: day(a.triggeredAt),
        }))
    : null;
  // Owners may add brands (to the list of those they can already open), so the switcher is worth showing even for a single brand.
  const brand = {
    brands: user.brands,
    activeId: user.businessId,
    canAdd: isOwner(user.roles),
  };

  return (
    <FilterNavigationProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-sm focus:text-page"
      >
        Skip to content
      </a>
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 border-r border-line bg-surface lg:block">
          <div className="sticky top-0 h-screen overflow-y-auto">
            <SidebarContent
              brand={brand}
              permissions={user.permissions}
              counts={counts}
            />
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <Header
            brand={brand}
            timezone={business.timezone}
            fyStartMonth={business.financialYearStart}
            email={user.email}
            roles={user.roles}
            permissions={user.permissions}
            twoStepEnabled={user.twoStepEnabled}
            counts={counts}
            notices={notices}
            signOutAction={signOutAction}
          />
          <FreshnessBar
            businessId={user.businessId}
            extra={
              <>
                <SyncButton canSync={granted.has("admin.users")} />
                {!user.twoStepEnabled ? <TwoStepNudge /> : null}
              </>
            }
          />
          <MainRegion>
            <SampleBanner businessId={user.businessId} />
            <ModuleTabs permissions={user.permissions} />
            {children}
          </MainRegion>
        </div>
      </div>
    </FilterNavigationProvider>
  );
}
