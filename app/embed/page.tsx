import { BarChart3, ExternalLink, PackageCheck, ShieldCheck, Store } from "lucide-react";

// What Shopify shows inside its admin for this app. It is public and holds nothing about any business (the figures are behind sign-in): it says what the app
// is, what it reads from the store, and opens the dashboard in its own tab, because a sign-in can't be completed inside someone else's frame.
export const metadata = { title: "D2C Growth" };

const READS = [
  { icon: Store, title: "Orders & customers", text: "Sales, payment mode, discount codes, repeat buyers and new-customer cost." },
  { icon: PackageCheck, title: "Draft orders & returns", text: "Hand-made orders left open, and refunds and returns after the sale." },
  { icon: BarChart3, title: "Order sources", text: "Which channel brought each order: ads, Google, WhatsApp, KwikEngage, direct." },
];

export default function EmbedPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-5 py-10">
      <header className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-lg font-semibold text-on-accent" aria-hidden>D</span>
        <div>
          <h1 className="text-xl font-semibold">D2C Growth</h1>
          <p className="text-sm text-ink-2">Command centre for Luxor Parker and Luxor Crayola</p>
        </div>
      </header>

      <section aria-labelledby="status" className="rounded-xl border border-line bg-surface p-5">
        <h2 id="status" className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck size={16} aria-hidden className="text-good-ink" /> This store is connected
        </h2>
        <p className="mt-1 text-sm text-ink-2">The app reads your store&apos;s data (it never changes anything in it) and brings it together with your ads, courier and payment reports.</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-3">
          {READS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="rounded-lg border border-line p-3">
              <Icon size={18} aria-hidden className="text-accent" />
              <p className="mt-2 text-sm font-medium">{title}</p>
              <p className="mt-1 text-xs text-ink-2">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <a href="/" target="_blank" rel="noopener" className="inline-flex w-fit items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-on-accent hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        Open the dashboard <ExternalLink size={15} aria-hidden />
      </a>
      <p className="text-xs text-muted">Sign-in opens in its own tab. Figures are shown only there, to signed-in team members.</p>
    </main>
  );
}
