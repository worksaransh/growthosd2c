"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useTransition, type ReactNode } from "react";

type FilterNavigation = { isPending: boolean; navigate: (href: string) => void };

const FilterNavigationContext = createContext<FilterNavigation | null>(null);

/** Lets the header's filter controls change the URL and lets the page body know a load is in flight. */
export function FilterNavigationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const navigate = (href: string) => startTransition(() => router.replace(href));
  return <FilterNavigationContext.Provider value={{ isPending, navigate }}>{children}</FilterNavigationContext.Provider>;
}

export function useFilterNavigation(): FilterNavigation {
  const context = useContext(FilterNavigationContext);
  if (!context) throw new Error("useFilterNavigation must be used inside FilterNavigationProvider");
  return context;
}

/** Keeps the previous content on screen, dimmed, while a filter change loads, rather than flashing a skeleton. */
export function MainRegion({ children }: { children: ReactNode }) {
  const { isPending } = useFilterNavigation();
  return (
    <main
      id="main"
      aria-busy={isPending}
      className={`mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 transition-opacity sm:px-6 lg:px-8 ${
        isPending ? "opacity-60" : ""
      }`}
    >
      {children}
    </main>
  );
}
