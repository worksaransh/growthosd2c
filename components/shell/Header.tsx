import type { PermissionKey } from "@/lib/access/permissions";
import { AccountMenu } from "./AccountMenu";
import { FilterBar } from "./FilterBar";
import { MobileNav } from "./MobileNav";

type HeaderProps = {
  businessName: string;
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

export function Header({ businessName, timezone, fyStartMonth, email, roles, permissions, twoStepEnabled, counts, signOutAction }: HeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2.5 sm:px-6 lg:px-8">
      <MobileNav businessName={businessName} permissions={permissions} counts={counts} />
      <div className="flex-1">
        <FilterBar timezone={timezone} fyStartMonth={fyStartMonth} />
      </div>
      <AccountMenu email={email} roles={roles} twoStepEnabled={twoStepEnabled} signOutAction={signOutAction} />
    </header>
  );
}
