import type { PermissionKey } from "@/lib/access/permissions";
import { BrandSwitcher } from "@/features/brands/BrandSwitcher";
import { canOpen } from "@/lib/access/routes";
import { AccountMenu } from "./AccountMenu";
import { CommandPalette } from "./CommandPalette";
import { FilterBar } from "./FilterBar";
import { MobileNav } from "./MobileNav";
import type { BrandSwitch } from "./Sidebar";

type HeaderProps = {
  brand: BrandSwitch;
  timezone: string;
  fyStartMonth: number;
  email: string;
  roles: string[];
  permissions: readonly PermissionKey[];
  /** The signed-in account asks for an authenticator code as well as the password. */
  twoStepEnabled: boolean;
  /** How many things need attention on a screen, by path. */
  counts?: Readonly<Record<string, number>>;
  signOutAction: () => Promise<void>;
};

export function Header({ brand, timezone, fyStartMonth, email, roles, permissions, twoStepEnabled, counts, signOutAction }: HeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-surface/85 px-4 backdrop-blur py-2.5 sm:px-6 lg:px-8">
      <MobileNav brand={brand} permissions={permissions} counts={counts} />
      {/* On a phone the sidebar is hidden, so the brand stays visible (and switchable) here. */}
      <div className="lg:hidden">
        <BrandSwitcher brands={brand.brands} activeId={brand.activeId} canAdd={brand.canAdd} compact />
      </div>
      <div className="flex-1">
        <FilterBar timezone={timezone} fyStartMonth={fyStartMonth} />
      </div>
      <CommandPalette permissions={permissions} canAsk={canOpen(new Set(permissions), "/ask")} />
      <AccountMenu email={email} roles={roles} twoStepEnabled={twoStepEnabled} signOutAction={signOutAction} />
    </header>
  );
}
