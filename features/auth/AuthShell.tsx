import { FileCheck2, ShieldCheck, Users } from "lucide-react";
import type { ReactNode } from "react";
import { AppLogo } from "@/components/brand/AppLogo";
import { SourceLogo } from "@/components/brand/SourceLogo";

const POINTS = [
  { icon: FileCheck2, title: "Traceable imports", text: "Every row points back to the file it came from, and every import can be rolled back." },
  { icon: ShieldCheck, title: "Honest numbers", text: "Where data is missing it says so. Nothing is estimated or filled in without a label." },
  { icon: Users, title: "Roles that hold", text: "Each person sees only what their role allows, checked on the server and not just hidden." },
];

function BrandLockup() {
  return (
    <div className="flex items-center gap-3">
      <AppLogo size={40} />
      <div>
        <p className="text-sm font-semibold leading-tight">D2C Growth</p>
        <p className="text-xs text-muted">Command Center</p>
      </div>
    </div>
  );
}

/**
 * The frame around the signed-out screens: the form on one side and, on wide screens, a few lines on what the
 * app is for on the other. The form comes first in the document, so it is what a screen reader meets first.
 */
export function AuthShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <main className="flex flex-1 flex-col items-center justify-center px-5 py-10 sm:px-8 lg:order-2">
        <div className={`w-full ${wide ? "max-w-md" : "max-w-sm"}`}>
          <div className="mb-9 lg:hidden">
            <BrandLockup />
          </div>
          {children}
        </div>
      </main>

      <aside
        aria-label="About this app"
        className="relative hidden overflow-hidden border-r border-line bg-surface lg:order-1 lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-10 xl:px-16"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-70 [background-image:radial-gradient(circle_at_1px_1px,var(--line-strong)_1px,transparent_0)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_25%_15%,black,transparent_70%)]"
        />
        <div aria-hidden className="pointer-events-none absolute -left-32 -top-32 size-[30rem] rounded-full bg-accent/10 blur-3xl" />

        <div className="relative">
          <BrandLockup />
        </div>

        <div className="relative max-w-lg">
          <p className="text-balance text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">Every number, traced to its source.</p>
          <p className="mt-3 text-base text-ink-2">
            Shopify, Meta Ads, Google Ads, Prozo and PayU in one dashboard, built from the files you upload.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2" aria-label="Works with">
            {["shopify", "meta_ads", "google_ads", "ga4", "clarity", "gokwik", "prozo", "payu", "whatsapp"].map((s) => (
              <SourceLogo key={s} source={s} size={34} />
            ))}
          </div>
          <ul className="mt-10 space-y-6">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-page text-ink-2">
                  <Icon size={18} />
                </span>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-0.5 text-sm text-ink-2">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-muted">Luxor Office · D2C Command Center</p>
      </aside>
    </div>
  );
}
