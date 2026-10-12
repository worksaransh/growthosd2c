import { AccountMenu } from "./AccountMenu";
import { FilterBar } from "./FilterBar";
import { MobileNav } from "./MobileNav";

type HeaderProps = {
  businessName: string;
  timezone: string;
  fyStartMonth: number;
  email: string;
  signOutAction: () => Promise<void>;
};

export function Header({ businessName, timezone, fyStartMonth, email, signOutAction }: HeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2.5 sm:px-6 lg:px-8">
      <MobileNav businessName={businessName} />
      <div className="flex-1">
        <FilterBar timezone={timezone} fyStartMonth={fyStartMonth} />
      </div>
      <AccountMenu email={email} signOutAction={signOutAction} />
    </header>
  );
}
